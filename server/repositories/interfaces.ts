import type {
  Challenge,
  ChallengeCheckIn,
  CustomCategory,
  DailyTarget,
  FinanceTransaction,
  Habit,
  HabitLog,
  MoneyPayment,
  MoneyRecord,
  NotificationPreferences,
  NotificationRecord,
  NotificationSubscription,
  PasswordResetToken,
  Reminder,
  SavingsGoal,
  SavingsTransaction,
  Session,
  SocialPost,
  Task,
  User,
  UserSettings,
} from '../types.ts';

export interface IUserRepository {
  create(user: User): Promise<User>;
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  update(id: string, patch: Partial<User>): Promise<User | null>;
  delete(id: string): Promise<boolean>;

  createSession(session: Session): Promise<Session>;
  findSessionByTokenHash(tokenHash: string): Promise<Session | null>;
  deleteSessionByTokenHash(tokenHash: string): Promise<void>;
  deleteSessionsByUser(userId: string): Promise<void>;

  createResetToken(token: PasswordResetToken): Promise<PasswordResetToken>;
  findResetTokenByHash(tokenHash: string): Promise<PasswordResetToken | null>;
  markResetTokenUsed(id: string, usedAt: string): Promise<void>;
}

export interface ISettingsRepository {
  get(userId: string): Promise<UserSettings | null>;
  upsert(settings: UserSettings): Promise<UserSettings>;
  listCategories(userId: string, scope?: CustomCategory['scope']): Promise<CustomCategory[]>;
  createCategory(category: CustomCategory): Promise<CustomCategory>;
  deleteCategory(userId: string, id: string): Promise<boolean>;
}

export interface ITaskRepository {
  list(userId: string, filter?: { date?: string; from?: string; to?: string; category?: string; priority?: string; status?: string; search?: string }): Promise<Task[]>;
  findById(userId: string, id: string): Promise<Task | null>;
  create(task: Task): Promise<Task>;
  update(userId: string, id: string, patch: Partial<Task>): Promise<Task | null>;
  delete(userId: string, id: string): Promise<boolean>;
}

export interface ITargetRepository {
  list(userId: string, filter?: { date?: string; from?: string; to?: string }): Promise<DailyTarget[]>;
  findById(userId: string, id: string): Promise<DailyTarget | null>;
  create(target: DailyTarget): Promise<DailyTarget>;
  update(userId: string, id: string, patch: Partial<DailyTarget>): Promise<DailyTarget | null>;
  delete(userId: string, id: string): Promise<boolean>;
}

export interface IHabitRepository {
  listHabits(userId: string): Promise<Habit[]>;
  findHabitById(userId: string, id: string): Promise<Habit | null>;
  createHabit(habit: Habit): Promise<Habit>;
  updateHabit(userId: string, id: string, patch: Partial<Habit>): Promise<Habit | null>;
  deleteHabit(userId: string, id: string): Promise<boolean>;

  listLogs(userId: string, filter?: { habitId?: string; date?: string; from?: string; to?: string }): Promise<HabitLog[]>;
  upsertLog(log: HabitLog): Promise<HabitLog>;
}

export interface IChallengeRepository {
  list(userId: string): Promise<Challenge[]>;
  findById(userId: string, id: string): Promise<Challenge | null>;
  create(challenge: Challenge): Promise<Challenge>;
  update(userId: string, id: string, patch: Partial<Challenge>): Promise<Challenge | null>;
  delete(userId: string, id: string): Promise<boolean>;

  listCheckIns(userId: string, challengeId?: string): Promise<ChallengeCheckIn[]>;
  findCheckInByDate(userId: string, challengeId: string, date: string): Promise<ChallengeCheckIn | null>;
  createCheckIn(checkIn: ChallengeCheckIn): Promise<ChallengeCheckIn>;
}

export interface ISocialPostRepository {
  list(userId: string, filter?: { platform?: string; status?: string; from?: string; to?: string; search?: string }): Promise<SocialPost[]>;
  findById(userId: string, id: string): Promise<SocialPost | null>;
  create(post: SocialPost): Promise<SocialPost>;
  update(userId: string, id: string, patch: Partial<SocialPost>): Promise<SocialPost | null>;
  delete(userId: string, id: string): Promise<boolean>;
}

export interface IMoneyRepository {
  listRecords(userId: string, direction?: MoneyRecord['direction']): Promise<MoneyRecord[]>;
  findRecordById(userId: string, id: string): Promise<MoneyRecord | null>;
  findRecordByIdempotencyKey(userId: string, key: string): Promise<MoneyRecord | null>;
  createRecord(record: MoneyRecord): Promise<MoneyRecord>;
  updateRecord(userId: string, id: string, patch: Partial<MoneyRecord>): Promise<MoneyRecord | null>;
  deleteRecord(userId: string, id: string): Promise<boolean>;

  listPayments(userId: string, recordId?: string): Promise<MoneyPayment[]>;
  findPaymentByIdempotencyKey(userId: string, key: string): Promise<MoneyPayment | null>;
  createPayment(payment: MoneyPayment): Promise<MoneyPayment>;
}

export interface IFinanceRepository {
  list(userId: string, filter?: { type?: FinanceTransaction['type']; category?: string; from?: string; to?: string; search?: string }): Promise<FinanceTransaction[]>;
  findById(userId: string, id: string): Promise<FinanceTransaction | null>;
  findByIdempotencyKey(userId: string, key: string): Promise<FinanceTransaction | null>;
  create(tx: FinanceTransaction): Promise<FinanceTransaction>;
  update(userId: string, id: string, patch: Partial<FinanceTransaction>): Promise<FinanceTransaction | null>;
  delete(userId: string, id: string): Promise<boolean>;
}

export interface ISavingsRepository {
  listGoals(userId: string): Promise<SavingsGoal[]>;
  findGoalById(userId: string, id: string): Promise<SavingsGoal | null>;
  createGoal(goal: SavingsGoal): Promise<SavingsGoal>;
  updateGoal(userId: string, id: string, patch: Partial<SavingsGoal>): Promise<SavingsGoal | null>;
  deleteGoal(userId: string, id: string): Promise<boolean>;

  listTransactions(userId: string, goalId?: string): Promise<SavingsTransaction[]>;
  findTransactionByIdempotencyKey(userId: string, key: string): Promise<SavingsTransaction | null>;
  createTransaction(tx: SavingsTransaction): Promise<SavingsTransaction>;
}

export interface IReminderRepository {
  list(userId: string, filter?: { category?: string; active?: boolean; search?: string }): Promise<Reminder[]>;
  findById(userId: string, id: string): Promise<Reminder | null>;
  create(reminder: Reminder): Promise<Reminder>;
  update(userId: string, id: string, patch: Partial<Reminder>): Promise<Reminder | null>;
  delete(userId: string, id: string): Promise<boolean>;
}

export interface INotificationRepository {
  getPreferences(userId: string): Promise<NotificationPreferences | null>;
  upsertPreferences(prefs: NotificationPreferences): Promise<NotificationPreferences>;

  listSubscriptions(userId: string): Promise<NotificationSubscription[]>;
  upsertSubscription(sub: NotificationSubscription): Promise<NotificationSubscription>;
  deleteSubscription(userId: string, id: string): Promise<boolean>;

  listRecords(userId: string, filter?: { status?: NotificationRecord['status']; limit?: number }): Promise<NotificationRecord[]>;
  findRecordById(userId: string, id: string): Promise<NotificationRecord | null>;
  findRecordByIdempotencyKey(userId: string, key: string): Promise<NotificationRecord | null>;
  createRecord(record: NotificationRecord): Promise<NotificationRecord>;
  updateRecord(userId: string, id: string, patch: Partial<NotificationRecord>): Promise<NotificationRecord | null>;
  listDueScheduled(nowIso: string): Promise<NotificationRecord[]>;
}

export interface IDataAdapter {
  readonly name: string;
  readonly isTemporary: boolean;
  readonly isPersistent: boolean;
  readonly users: IUserRepository;
  readonly settings: ISettingsRepository;
  readonly tasks: ITaskRepository;
  readonly targets: ITargetRepository;
  readonly habits: IHabitRepository;
  readonly challenges: IChallengeRepository;
  readonly socialPosts: ISocialPostRepository;
  readonly money: IMoneyRepository;
  readonly finance: IFinanceRepository;
  readonly savings: ISavingsRepository;
  readonly reminders: IReminderRepository;
  readonly notifications: INotificationRepository;
  deleteAllUserData(userId: string): Promise<void>;
}
