import type { Request, Response } from 'express';
import { getOwnerKey } from '../middleware/accessControl.ts';
import {
  ChallengeEntryModel,
  ChallengeModel,
  DailyTargetModel,
  HabitEntryModel,
  HabitModel,
  NotificationHistoryModel,
  ReminderModel,
  SocialMediaPostModel,
  TaskModel,
  UserSettingModel,
} from '../models/index.ts';
import {
  DEFAULT_ISLAMIC_HABITS,
  addDays,
  computeChallengeMetrics,
  computeHabitStreak,
  detectOverlappingTaskIds,
  localDateTimeToUtcDate,
  summarizeSocialPosts,
  todayInTimezone,
} from '../utils/businessLogic.ts';
import {
  AppError,
  assertValidObjectId,
  challengeCheckInSchema,
  challengeCreateSchema,
  habitCreateSchema,
  habitLogSchema,
  parseBody,
  reminderCreateSchema,
  sanitizeExternalUrl,
  socialPostCreateSchema,
  socialPostUpdateSchema,
  targetCreateSchema,
  targetUpdateSchema,
  taskCreateSchema,
  taskUpdateSchema,
} from '../utils/validation.ts';

async function getOwnerTimezone(ownerKey: string): Promise<string> {
  const s = await UserSettingModel.findOne({ key: ownerKey }).select('timezone').lean();
  return s?.timezone || 'Asia/Karachi';
}

export async function ensureDefaultHabits(ownerKey: string): Promise<void> {
  for (const h of DEFAULT_ISLAMIC_HABITS) {
    await HabitModel.updateOne(
      { ownerKey, slug: h.slug },
      {
        $setOnInsert: {
          ownerKey,
          slug: h.slug,
          name: h.name,
          category: h.category,
          description: h.description,
          reminderTime: h.reminderTime,
          isDefault: true,
          active: true,
        },
      },
      { upsert: true }
    );
  }
}

// ---------- TASKS ----------
export async function listTasks(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const tz = await getOwnerTimezone(ownerKey);
  const date = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : undefined;
  const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
  const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));

  const filter: Record<string, unknown> = { ownerKey };
  if (date) filter.date = date;
  else if (startDate || endDate) {
    const range: Record<string, string> = {};
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) range.$gte = startDate;
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) range.$lte = endDate;
    if (Object.keys(range).length > 0) filter.date = range;
  }
  if (status) filter.status = status;
  if (category) filter.category = category;

  const docs = await TaskModel.find(filter).sort({ date: 1, startTime: 1 }).limit(limit);
  const raw = docs.map((d) => d.toJSON() as { id: string; date: string; startTime: string; endTime: string; status: string });
  const overlaps = detectOverlappingTaskIds(raw);
  const items = raw.map((t) => ({ ...t, hasOverlap: overlaps.has(t.id) }));

  res.json({
    success: true,
    data: {
      date: date || todayInTimezone(tz),
      items,
      summary: {
        total: items.length,
        completed: items.filter((t) => t.status === 'completed').length,
        pending: items.filter((t) => t.status === 'pending' || t.status === 'in_progress').length,
        overlapCount: overlaps.size,
      },
    },
  });
}

export async function createTask(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const data = parseBody(taskCreateSchema, req.body);
  const created = await TaskModel.create({
    ownerKey,
    ...data,
    completedAt: data.status === 'completed' ? new Date() : undefined,
  });
  res.status(201).json({ success: true, data: created.toJSON() });
}

export async function updateTask(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'task ID');
  const patch = parseBody(taskUpdateSchema, req.body);
  const existing = await TaskModel.findOne({ _id: id, ownerKey });
  if (!existing) throw new AppError(404, 'Task not found.', 'NOT_FOUND');

  const nextStart = patch.startTime || existing.startTime;
  const nextEnd = patch.endTime || existing.endTime;
  if (nextEnd <= nextStart) throw new AppError(400, 'End time must be after start time.', 'VALIDATION_ERROR');

  Object.assign(existing, patch);
  if (patch.status === 'completed' && !existing.completedAt) existing.completedAt = new Date();
  if (patch.status && patch.status !== 'completed') existing.completedAt = undefined;
  await existing.save();

  res.json({ success: true, data: existing.toJSON() });
}

export async function deleteTask(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'task ID');
  const deleted = await TaskModel.findOneAndDelete({ _id: id, ownerKey });
  if (!deleted) throw new AppError(404, 'Task not found.', 'NOT_FOUND');
  res.json({ success: true, data: { deletedId: id } });
}

// ---------- DAILY TARGETS ----------
export async function listTargets(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const tz = await getOwnerTimezone(ownerKey);
  const date = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : undefined;
  const filter: Record<string, unknown> = { ownerKey };
  if (date) filter.date = date;

  const docs = await DailyTargetModel.find(filter).sort({ date: -1, isMain: -1, createdAt: -1 }).limit(200);
  res.json({
    success: true,
    data: {
      date: date || todayInTimezone(tz),
      items: docs.map((d) => d.toJSON()),
    },
  });
}

export async function createTarget(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const data = parseBody(targetCreateSchema, req.body);
  if (data.isMain) {
    await DailyTargetModel.updateMany({ ownerKey, date: data.date }, { $set: { isMain: false } });
  }
  const status = data.progress >= 100 ? 'achieved' : 'pending';
  const created = await DailyTargetModel.create({
    ownerKey,
    ...data,
    status,
    updates: data.progress > 0 ? [{ progress: data.progress, note: 'Initial progress' }] : [],
  });
  res.status(201).json({ success: true, data: created.toJSON() });
}

export async function updateTarget(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'target ID');
  const patch = parseBody(targetUpdateSchema, req.body);
  const existing = await DailyTargetModel.findOne({ _id: id, ownerKey });
  if (!existing) throw new AppError(404, 'Daily target not found.', 'NOT_FOUND');

  if (patch.isMain === true) {
    await DailyTargetModel.updateMany({ ownerKey, date: existing.date, _id: { $ne: existing._id } }, { $set: { isMain: false } });
  }

  if (patch.title !== undefined) existing.title = patch.title;
  if (patch.description !== undefined) existing.description = patch.description;
  if (patch.isMain !== undefined) existing.isMain = patch.isMain;
  if (patch.priority !== undefined) existing.priority = patch.priority;

  if (patch.progress !== undefined) {
    existing.progress = patch.progress;
    existing.updates.push({ progress: patch.progress, note: patch.note || 'Progress updated', createdAt: new Date() });
    if (patch.progress >= 100 && !patch.status) existing.status = 'achieved';
    else if (patch.progress < 100 && existing.status === 'achieved' && !patch.status) existing.status = 'pending';
  }
  if (patch.status !== undefined) {
    existing.status = patch.status;
    if (patch.status === 'achieved' && existing.progress < 100) existing.progress = 100;
  }

  await existing.save();
  res.json({ success: true, data: existing.toJSON() });
}

export async function deleteTarget(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'target ID');
  const deleted = await DailyTargetModel.findOneAndDelete({ _id: id, ownerKey });
  if (!deleted) throw new AppError(404, 'Daily target not found.', 'NOT_FOUND');
  res.json({ success: true, data: { deletedId: id } });
}

// ---------- HABITS & HABIT ENTRIES ----------
export async function listHabits(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  await ensureDefaultHabits(ownerKey);
  const tz = await getOwnerTimezone(ownerKey);
  const date = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : todayInTimezone(tz);
  const monthStart = `${date.slice(0, 7)}-01`;
  const weekStart = addDays(date, -6);

  const [habits, entries] = await Promise.all([
    HabitModel.find({ ownerKey, active: true }).sort({ isDefault: -1, createdAt: 1 }),
    HabitEntryModel.find({ ownerKey, date: { $gte: addDays(date, -60), $lte: date } }),
  ]);

  const normEntries = entries.map((e) => ({
    habitId: String(e.habitId),
    date: e.date,
    completed: Boolean(e.completed),
    note: e.note || '',
  }));

  const items = habits.map((h) => {
    const obj = h.toJSON() as { id: string; category: string };
    const todayLog = normEntries.find((e) => e.habitId === obj.id && e.date === date);
    const weekCompleted = normEntries.filter((e) => e.habitId === obj.id && e.completed && e.date >= weekStart && e.date <= date).length;
    const monthCompleted = normEntries.filter((e) => e.habitId === obj.id && e.completed && e.date >= monthStart && e.date <= date).length;
    return {
      ...obj,
      completed: Boolean(todayLog?.completed),
      todayCompleted: Boolean(todayLog?.completed),
      note: todayLog?.note || '',
      todayNote: todayLog?.note || '',
      streak: computeHabitStreak(normEntries, obj.id, date),
      weekCompleted,
      monthCompleted,
    };
  });

  const prayers = items.filter((i) => i.category === 'prayer');
  res.json({
    success: true,
    data: {
      date,
      items,
      summary: {
        prayersTotal: prayers.length,
        prayersCompleted: prayers.filter((p) => p.todayCompleted).length,
        totalHabits: items.length,
        completedHabits: items.filter((i) => i.todayCompleted).length,
      },
    },
  });
}

export async function createHabit(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const data = parseBody(habitCreateSchema, req.body);
  const created = await HabitModel.create({ ownerKey, ...data, isDefault: false, active: true });
  res.status(201).json({ success: true, data: { ...created.toJSON(), streak: 0, todayCompleted: false } });
}

export async function logHabit(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const habitId = assertValidObjectId(String(req.params.id), 'habit ID');
  const data = parseBody(habitLogSchema, req.body);
  const habit = await HabitModel.findOne({ _id: habitId, ownerKey });
  if (!habit) throw new AppError(404, 'Habit not found.', 'NOT_FOUND');

  const entry = await HabitEntryModel.findOneAndUpdate(
    { habitId: habit._id, ownerKey, date: data.date },
    { $set: { ownerKey, completed: data.completed, note: data.note } },
    { upsert: true, new: true }
  );
  res.json({ success: true, data: entry.toJSON() });
}

export async function deleteHabit(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'habit ID');
  const habit = await HabitModel.findOne({ _id: id, ownerKey });
  if (!habit) throw new AppError(404, 'Habit not found.', 'NOT_FOUND');
  if (habit.isDefault) {
    habit.active = false;
    await habit.save();
  } else {
    await HabitEntryModel.deleteMany({ habitId: habit._id, ownerKey });
    await HabitModel.deleteOne({ _id: habit._id, ownerKey });
  }
  res.json({ success: true, data: { deletedId: id } });
}

// ---------- CHALLENGES & CHALLENGE ENTRIES ----------
export async function listChallenges(_req: Request, res: Response) {
  const ownerKey = getOwnerKey(_req);
  const tz = await getOwnerTimezone(ownerKey);
  const today = todayInTimezone(tz);
  const [challenges, entries] = await Promise.all([
    ChallengeModel.find({ ownerKey }).sort({ createdAt: -1 }),
    ChallengeEntryModel.find({ ownerKey }).sort({ date: -1 }),
  ]);
  const normEntries = entries.map((e) => {
    const obj = e.toJSON() as { challengeId: string; date: string; status: 'completed' | 'missed'; [k: string]: unknown };
    return { ...obj, challengeId: String(obj.challengeId) };
  });
  const items = challenges.map((c) => computeChallengeMetrics(c.toJSON() as { id: string; durationDays: number }, normEntries, today));
  res.json({ success: true, data: { today, items } });
}

export async function createChallenge(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const data = parseBody(challengeCreateSchema, req.body);
  const durationDays = data.type === '7-day' ? 7 : data.type === '21-day' ? 21 : data.durationDays || 7;
  const endDate = addDays(data.startDate, durationDays - 1);
  const created = await ChallengeModel.create({
    ownerKey,
    ...data,
    durationDays,
    endDate,
  });
  const tz = await getOwnerTimezone(ownerKey);
  res.status(201).json({
    success: true,
    data: computeChallengeMetrics(created.toJSON() as { id: string; durationDays: number }, [], todayInTimezone(tz)),
  });
}

export async function checkInChallenge(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'challenge ID');
  const data = parseBody(challengeCheckInSchema, req.body);
  const challenge = await ChallengeModel.findOne({ _id: id, ownerKey });
  if (!challenge) throw new AppError(404, 'Challenge not found.', 'NOT_FOUND');

  const safeProof = data.proofUrl ? sanitizeExternalUrl(data.proofUrl) : '';
  let entry;
  try {
    entry = await ChallengeEntryModel.create({
      ownerKey,
      challengeId: challenge._id,
      date: data.date,
      status: data.status,
      note: data.note,
      proofUrl: safeProof,
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new AppError(409, 'A check-in already exists for this challenge on this date.', 'DUPLICATE_CHECKIN');
    }
    throw err;
  }

  const allEntries = await ChallengeEntryModel.find({ challengeId: challenge._id, ownerKey }).sort({ date: -1 });
  const norm = allEntries.map((e) => {
    const obj = e.toJSON() as { challengeId: string; date: string; status: 'completed' | 'missed'; [k: string]: unknown };
    return { ...obj, challengeId: String(obj.challengeId) };
  });
  const tz = await getOwnerTimezone(ownerKey);
  res.status(201).json({
    success: true,
    data: {
      entry: entry.toJSON(),
      challenge: computeChallengeMetrics(challenge.toJSON() as { id: string; durationDays: number }, norm, todayInTimezone(tz)),
    },
  });
}

export async function deleteChallenge(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'challenge ID');
  const deleted = await ChallengeModel.findOneAndDelete({ _id: id, ownerKey });
  if (!deleted) throw new AppError(404, 'Challenge not found.', 'NOT_FOUND');
  await ChallengeEntryModel.deleteMany({ challengeId: deleted._id, ownerKey });
  res.json({ success: true, data: { deletedId: id } });
}

// ---------- SOCIAL MEDIA POSTS ----------
export async function listSocialPosts(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const platform = typeof req.query.platform === 'string' ? req.query.platform : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const filter: Record<string, unknown> = { ownerKey };
  if (platform) filter.platform = platform;
  if (status) filter.status = status;

  const docs = await SocialMediaPostModel.find(filter).sort({ scheduledDate: 1, createdAt: -1 }).limit(300);
  const items = docs.map((d) => d.toJSON() as { platform: string; customPlatform?: string; status: 'idea' | 'planned' | 'scheduled' | 'published' | 'cancelled' });
  res.json({ success: true, data: { items, summary: summarizeSocialPosts(items) } });
}

export async function createSocialPost(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const data = parseBody(socialPostCreateSchema, req.body);
  const publishedUrl = data.publishedUrl ? sanitizeExternalUrl(data.publishedUrl) : '';
  const created = await SocialMediaPostModel.create({
    ownerKey,
    ...data,
    publishedUrl,
    publishedAt: data.status === 'published' ? new Date() : undefined,
  });
  res.status(201).json({ success: true, data: created.toJSON() });
}

export async function updateSocialPost(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'post ID');
  const patch = parseBody(socialPostUpdateSchema, req.body);
  const existing = await SocialMediaPostModel.findOne({ _id: id, ownerKey });
  if (!existing) throw new AppError(404, 'Social post not found.', 'NOT_FOUND');

  if (patch.publishedUrl !== undefined) {
    patch.publishedUrl = patch.publishedUrl ? sanitizeExternalUrl(patch.publishedUrl) : '';
  }
  Object.assign(existing, patch);
  if (patch.status === 'published' && !existing.publishedAt) existing.publishedAt = new Date();
  await existing.save();
  res.json({ success: true, data: existing.toJSON() });
}

export async function deleteSocialPost(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'post ID');
  const deleted = await SocialMediaPostModel.findOneAndDelete({ _id: id, ownerKey });
  if (!deleted) throw new AppError(404, 'Social post not found.', 'NOT_FOUND');
  res.json({ success: true, data: { deletedId: id } });
}

// ---------- REMINDERS ----------
export async function listReminders(_req: Request, res: Response) {
  const ownerKey = getOwnerKey(_req);
  const docs = await ReminderModel.find({ ownerKey }).sort({ date: 1, time: 1 }).limit(300);
  res.json({ success: true, data: { items: docs.map((d) => d.toJSON()) } });
}

export async function createReminder(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const data = parseBody(reminderCreateSchema, req.body);
  const tz = await getOwnerTimezone(ownerKey);
  const created = await ReminderModel.create({ ownerKey, ...data });

  // Also queue server-side NotificationHistory entry using exact UTC timestamp
  if (data.active) {
    const scheduledFor = localDateTimeToUtcDate(data.date, data.time, tz);
    await NotificationHistoryModel.create({
      ownerKey,
      reminderId: created._id,
      category: data.category,
      title: data.title,
      body: data.description || `Scheduled ${data.category} reminder`,
      url: '/reminders',
      scheduledFor,
      status: 'scheduled',
      soundEnabled: data.soundEnabled,
      vibrationEnabled: data.vibrationEnabled,
      idempotencyKey: `rem_${created._id}_${data.date}_${data.time}`,
    }).catch(() => undefined);
  }

  res.status(201).json({ success: true, data: created.toJSON() });
}

export async function updateReminder(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'reminder ID');
  const patch = parseBody(reminderCreateSchema.partial(), req.body);
  const existing = await ReminderModel.findOne({ _id: id, ownerKey });
  if (!existing) throw new AppError(404, 'Reminder not found.', 'NOT_FOUND');

  Object.assign(existing, patch);
  await existing.save();

  if (patch.active === false) {
    await NotificationHistoryModel.updateMany({ reminderId: existing._id, ownerKey, status: 'scheduled' },
      { $set: { status: 'cancelled' } }
    );
  }
  res.json({ success: true, data: existing.toJSON() });
}

export async function deleteReminder(req: Request, res: Response) {
  const ownerKey = getOwnerKey(req);
  const id = assertValidObjectId(String(req.params.id), 'reminder ID');
  const deleted = await ReminderModel.findOneAndDelete({ _id: id, ownerKey });
  if (!deleted) throw new AppError(404, 'Reminder not found.', 'NOT_FOUND');
  await NotificationHistoryModel.updateMany({ reminderId: deleted._id, ownerKey, status: 'scheduled' }, { $set: { status: 'cancelled' } });
  res.json({ success: true, data: { deletedId: id } });
}
