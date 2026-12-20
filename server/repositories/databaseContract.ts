/**
 * Database Contract, Index Definitions, Transaction & Isolation Specification.
 *
 * When the project owner selects the permanent database (PostgreSQL, MongoDB,
 * Firestore, MySQL, etc.), implement IDataAdapter against that engine using
 * these exact collection/table constraints and uniqueness guarantees.
 */

export interface IndexDefinition {
  collection: string;
  fields: string[];
  unique?: boolean;
  notes?: string;
}

export const DATABASE_INDEXES: IndexDefinition[] = [
  { collection: 'users', fields: ['email'], unique: true, notes: 'Case-insensitive normalized lowercase email' },
  { collection: 'sessions', fields: ['tokenHash'], unique: true },
  { collection: 'sessions', fields: ['userId', 'expiresAt'] },
  { collection: 'password_reset_tokens', fields: ['tokenHash'], unique: true },
  { collection: 'user_settings', fields: ['userId'], unique: true },
  { collection: 'tasks', fields: ['userId', 'date', 'startTime'] },
  { collection: 'tasks', fields: ['userId', 'status'] },
  { collection: 'daily_targets', fields: ['userId', 'date'] },
  { collection: 'habits', fields: ['userId', 'category'] },
  { collection: 'habit_logs', fields: ['userId', 'habitId', 'date'], unique: true, notes: 'Never auto-mark prayers or overwrite distinct dates' },
  { collection: 'challenges', fields: ['userId', 'startDate'] },
  { collection: 'challenge_checkins', fields: ['userId', 'challengeId', 'date'], unique: true, notes: 'Strictly prevents duplicate daily check-ins' },
  { collection: 'social_posts', fields: ['userId', 'scheduledDate', 'platform'] },
  { collection: 'money_records', fields: ['userId', 'direction', 'dueDate'] },
  { collection: 'money_records', fields: ['userId', 'idempotencyKey'], unique: true, notes: 'Sparse unique when idempotencyKey provided' },
  { collection: 'money_payments', fields: ['userId', 'recordId', 'date'] },
  { collection: 'money_payments', fields: ['userId', 'idempotencyKey'], unique: true, notes: 'Prevents duplicate partial payment entries' },
  { collection: 'finance_transactions', fields: ['userId', 'type', 'date'] },
  { collection: 'finance_transactions', fields: ['userId', 'idempotencyKey'], unique: true },
  { collection: 'savings_goals', fields: ['userId', 'targetDate'] },
  { collection: 'savings_transactions', fields: ['userId', 'goalId', 'date'] },
  { collection: 'savings_transactions', fields: ['userId', 'idempotencyKey'], unique: true },
  { collection: 'reminders', fields: ['userId', 'active', 'date', 'time'] },
  { collection: 'notification_preferences', fields: ['userId'], unique: true },
  { collection: 'notification_subscriptions', fields: ['userId', 'endpoint'], unique: true },
  { collection: 'notification_records', fields: ['userId', 'idempotencyKey'], unique: true, notes: 'Prevents duplicate notification dispatch' },
  { collection: 'notification_records', fields: ['status', 'scheduledFor'], notes: 'Supports server-side scheduler polling' },
];

export const TRANSACTION_REQUIREMENTS = [
  'Deleting a user account MUST cascade inside a single atomic transaction (or batched deletes) across every user-scoped collection.',
  'Recording a money partial payment MUST verify ownership and remaining balance atomically to avoid overpayment race conditions.',
  'Recording a savings withdrawal MUST verify sufficient goal balance inside a transaction before appending the ledger entry.',
  'Claiming due scheduled notifications for dispatch MUST atomically transition status from "scheduled" to "processing" to prevent multi-worker duplicates.',
] as const;

export const USER_ISOLATION_RULES = [
  'Every query and mutation MUST filter by authenticated req.user.id.',
  'Never trust userId passed in request bodies or query strings.',
  'Deleting or updating a resource by ID MUST check BOTH id AND userId before mutating.',
] as const;
