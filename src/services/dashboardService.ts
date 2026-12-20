import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { auth, db } from '../lib/firebase.ts';
import { OperationType, handleFirestoreError } from '../lib/firebaseErrors.ts';
import type { DashboardData, MoneyPayment } from '../lib/types.ts';
import { listChallengesWithEntries } from './challengeService.ts';
import { buildProductivitySeries, tsToIso } from './firestoreHelpers.ts';
import { listHabitsAndEntries } from './habitService.ts';
import { listFinanceEntries, listMoneyRecords } from './moneyService.ts';
import { listNotificationHistory } from './notificationService.ts';
import { listSavingsGoals } from './savingsService.ts';
import { listSocialPosts } from './socialMediaService.ts';
import { listTargets } from './targetService.ts';
import { listTasks } from './taskService.ts';

export async function loadDashboardData(
  uid: string,
  today: string,
  timezone: string,
  currency: string
): Promise<DashboardData> {
  const [
    tasksRes,
    targetsRes,
    habitsRes,
    challenges,
    receivablesRes,
    financeRes,
    savingsRes,
    notifications,
    paymentsSnap,
  ] = await Promise.all([
    listTasks(uid),
    listTargets(uid),
    listHabitsAndEntries(uid, today),
    listChallengesWithEntries(uid, today),
    listMoneyRecords(uid, 'receivable', today),
    listFinanceEntries(uid),
    listSavingsGoals(uid),
    listNotificationHistory(uid),
    getDocs(query(collection(db, 'paymentTransactions'), where('userId', '==', uid), limit(100))).catch((err) => {
      handleFirestoreError(err, OperationType.LIST, 'paymentTransactions', auth.currentUser);
    }),
  ]);

  const todayTasks = tasksRes.items.filter((t) => t.date === today && t.status !== 'cancelled');
  const todayTasksCompleted = todayTasks.filter((t) => t.status === 'completed').length;

  const todayTargets = targetsRes.items.filter((t) => t.date === today);
  const mainTarget = todayTargets.find((t) => t.isMain) || todayTargets[0] || null;
  const dailyTargetProgress = mainTarget ? mainTarget.progress : 0;

  const monthPrefix = today.slice(0, 7);
  const monthTasks = tasksRes.items.filter((t) => t.date.startsWith(monthPrefix) && t.status !== 'cancelled');
  const monthCompleted = monthTasks.filter((t) => t.status === 'completed').length;
  const monthlyProductivity = monthTasks.length > 0 ? Math.round((monthCompleted / monthTasks.length) * 100) : 0;

  const dailyProgress =
    todayTasks.length > 0
      ? Math.round((todayTasksCompleted / todayTasks.length) * 100)
      : dailyTargetProgress;

  const challenge7 = challenges.find((c) => c.type === '7-day' && !c.isCompleted) || challenges.find((c) => c.type === '7-day') || null;
  const challenge21 = challenges.find((c) => c.type === '21-day' && !c.isCompleted) || challenges.find((c) => c.type === '21-day') || null;

  // Map recent payment transactions with person name from receivables/payables
  const payablesRes = await listMoneyRecords(uid, 'payable', today);
  const recordLookup = new Map<string, { personName: string; direction: 'receivable' | 'payable' }>();
  for (const r of receivablesRes.items) recordLookup.set(r.id, { personName: r.personName, direction: 'receivable' });
  for (const p of payablesRes.items) recordLookup.set(p.id, { personName: p.personName, direction: 'payable' });

  const recentMoneyTransactions: Array<MoneyPayment & { personName: string; direction: 'receivable' | 'payable' }> =
    paymentsSnap.docs
      .map((d) => {
        const data = d.data();
        const recId = String(data.recordId || '');
        const meta = recordLookup.get(recId);
        return {
          id: d.id,
          recordId: recId,
          amount: Number(data.amount || 0),
          date: String(data.date || ''),
          method: String(data.method || 'Cash'),
          note: data.note ? String(data.note) : undefined,
          createdAt: tsToIso(data.createdAt),
          personName: meta?.personName || 'Contact',
          direction: (data.direction as 'receivable' | 'payable') || meta?.direction || 'receivable',
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, 6);

  return {
    today,
    timezone,
    currency,
    kpis: {
      todayTasksCompleted,
      todayTasksTotal: todayTasks.length,
      dailyTargetProgress,
      dailyProgress,
      prayersCompleted: habitsRes.summary.prayersCompleted,
      prayersTotal: habitsRes.summary.prayersTotal,
      challenge7,
      challenge21,
      monthlyProductivity,
    },
    todaySchedule: todayTasks.slice(0, 8),
    mainTarget,
    islamicHabits: habitsRes.items,
    moneySummary: receivablesRes.summary,
    recentMoneyTransactions,
    financeSummary: {
      totalIncome: financeRes.summary.totalIncome,
      totalExpenses: financeRes.summary.totalExpenses,
      netBalance: financeRes.summary.netBalance,
    },
    savings: {
      primaryGoal: savingsRes.items.find((g) => !g.isCompleted) || savingsRes.items[0] || null,
      totalSaved: savingsRes.summary.totalSaved,
      totalTarget: savingsRes.summary.totalTarget,
      goalCount: savingsRes.summary.goalCount,
    },
    productivitySeries: buildProductivitySeries(tasksRes.items, targetsRes.items, today, 7),
    notifications: notifications.slice(0, 8),
    unreadNotificationCount: notifications.filter((n) => n.status !== 'opened' && n.status !== 'cancelled').length,
  };
}

export async function loadReportsData(uid: string, today: string) {
  const [tasksRes, targetsRes, habitsRes, challenges, socialRes, recRes, financeRes, savingsRes] = await Promise.all([
    listTasks(uid),
    listTargets(uid),
    listHabitsAndEntries(uid, today),
    listChallengesWithEntries(uid, today),
    listSocialPosts(uid),
    listMoneyRecords(uid, 'receivable', today),
    listFinanceEntries(uid),
    listSavingsGoals(uid),
  ]);

  return {
    tasks: tasksRes.summary,
    targets: targetsRes.report,
    habits: habitsRes.summary,
    challenges: {
      total: challenges.length,
      completed: challenges.filter((c) => c.isCompleted).length,
      active: challenges.filter((c) => !c.isCompleted).length,
      items: challenges,
    },
    social: socialRes.summary,
    money: recRes.summary,
    finance: financeRes.summary,
    savings: savingsRes.summary,
    productivity7: buildProductivitySeries(tasksRes.items, targetsRes.items, today, 7),
    productivity30: buildProductivitySeries(tasksRes.items, targetsRes.items, today, 30),
  };
}

export async function globalSearch(uid: string, qText: string) {
  const q = qText.trim().toLowerCase();
  if (!q) return { tasks: [], targets: [], habits: [], challenges: [], social: [], receivables: [], payables: [], savings: [] };

  const [tasksRes, targetsRes, habitsRes, challenges, socialRes, recRes, payRes, savingsRes] = await Promise.all([
    listTasks(uid),
    listTargets(uid),
    listHabitsAndEntries(uid, new Date().toISOString().slice(0, 10)),
    listChallengesWithEntries(uid, new Date().toISOString().slice(0, 10)),
    listSocialPosts(uid),
    listMoneyRecords(uid, 'receivable', new Date().toISOString().slice(0, 10)),
    listMoneyRecords(uid, 'payable', new Date().toISOString().slice(0, 10)),
    listSavingsGoals(uid),
  ]);

  return {
    tasks: tasksRes.items.filter((t) => `${t.title} ${t.description} ${t.category}`.toLowerCase().includes(q)).slice(0, 6),
    targets: targetsRes.items.filter((t) => `${t.title} ${t.description}`.toLowerCase().includes(q)).slice(0, 6),
    habits: habitsRes.items.filter((h) => h.name.toLowerCase().includes(q)).slice(0, 6),
    challenges: challenges.filter((c) => `${c.name} ${c.description}`.toLowerCase().includes(q)).slice(0, 6),
    social: socialRes.items.filter((p) => `${p.title} ${p.platform} ${p.caption}`.toLowerCase().includes(q)).slice(0, 6),
    receivables: recRes.items.filter((r) => `${r.personName} ${r.reason}`.toLowerCase().includes(q)).slice(0, 6),
    payables: payRes.items.filter((p) => `${p.personName} ${p.reason}`.toLowerCase().includes(q)).slice(0, 6),
    savings: savingsRes.items.filter((g) => g.title.toLowerCase().includes(q)).slice(0, 6),
  };
}
