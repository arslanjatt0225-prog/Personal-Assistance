import React, { useEffect, useState } from 'react';
import { ExternalLink, Plus, Share2, Trash2 } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { localTodayIso } from '../lib/api.ts';
import { formatReadableFirebaseError } from '../lib/firebaseErrors.ts';
import type { SocialPostItem } from '../lib/types.ts';
import { createSocialPost, deleteSocialPost, listSocialPosts, updateSocialPost } from '../services/socialMediaService.ts';

interface SocialMediaViewProps {
  uid: string;
  timezone: string;
}

const PLATFORMS: SocialPostItem['platform'][] = ['Facebook', 'Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'Other'];

export function SocialMediaView({ uid, timezone }: SocialMediaViewProps) {
  const today = localTodayIso(timezone);
  const [items, setItems] = useState<SocialPostItem[]>([]);
  const [stats, setStats] = useState<{ total: number; published: number; scheduled: number; planned: number; ideas: number; byPlatform: Record<string, { total: number; published: number }> }>({
    total: 0, published: 0, scheduled: 0, planned: 0, ideas: 0, byPlatform: {},
  });
  const [platformFilter, setPlatformFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [error, setError] = useState('');

  const [platform, setPlatform] = useState<SocialPostItem['platform']>('Instagram');
  const [customPlatform, setCustomPlatform] = useState('');
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [contentType, setContentType] = useState('Post');
  const [scheduledDate, setScheduledDate] = useState(today);
  const [scheduledTime, setScheduledTime] = useState('12:00');
  const [status, setStatus] = useState<SocialPostItem['status']>('planned');
  const [publishedUrl, setPublishedUrl] = useState('');
  const [urlDrafts, setUrlDrafts] = useState<Record<string, string>>({});

  const load = async () => {
    setError('');
    try {
      const res = await listSocialPosts(uid);
      const filtered = res.items.filter((p) => {
        if (platformFilter !== 'all' && p.platform !== platformFilter) return false;
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        return true;
      });
      setItems(filtered);
      setStats(res.summary);
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  useEffect(() => {
    load();
  }, [uid, platformFilter, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await createSocialPost({
        platform,
        customPlatform: platform === 'Other' ? customPlatform : undefined,
        title,
        caption,
        contentType,
        scheduledDate,
        scheduledTime,
        status,
        publishedUrl: publishedUrl || undefined,
      });
      setTitle('');
      setCaption('');
      setPublishedUrl('');
      await load();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const updatePost = async (id: string, patch: Partial<SocialPostItem>) => {
    setError('');
    try {
      await updateSocialPost(id, patch);
      await load();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const deletePost = async (id: string) => {
    try {
      await deleteSocialPost(id);
      await load();
    } catch (err) {
      setError(formatReadableFirebaseError(err));
    }
  };

  const chartData = Object.entries(stats.byPlatform).map(([name, val]) => ({
    name,
    total: val.total,
    published: val.published,
  }));

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-pink-600 to-rose-600 text-white p-6 shadow-md">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Share2 className="w-5 h-5" /> Social Media Content Tracker
        </h2>
        <p className="text-sm text-pink-100 mt-1 tabular-nums">
          {stats.total} total · {stats.published} published · {stats.scheduled} scheduled · {stats.planned} planned · {stats.ideas} ideas
        </p>
        <p className="text-[11px] text-pink-100/85 mt-1">
          Publishing statuses reflect your manual updates and saved URLs; posts are not auto-published without a verified platform API.
        </p>
      </div>

      <form onSubmit={handleCreate} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-3">
        <select value={platform} onChange={(e) => setPlatform(e.target.value as SocialPostItem['platform'])} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm">
          {PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        {platform === 'Other' && (
          <input value={customPlatform} onChange={(e) => setCustomPlatform(e.target.value)} placeholder="Platform name" className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        )}
        <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Post title" className="md:col-span-4 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <input value={contentType} onChange={(e) => setContentType(e.target.value)} placeholder="Type (Reel, Post, Video)" className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <input type="date" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs" />
        <input type="time" value={scheduledTime} onChange={(e) => setScheduledTime(e.target.value)} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs" />
        <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption / hook..." className="md:col-span-5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm" />
        <select value={status} onChange={(e) => setStatus(e.target.value as SocialPostItem['status'])} className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm">
          <option value="idea">Idea</option>
          <option value="planned">Planned</option>
          <option value="scheduled">Scheduled</option>
          <option value="published">Published</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <input value={publishedUrl} onChange={(e) => setPublishedUrl(e.target.value)} placeholder="Final URL (https://...)" className="md:col-span-3 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs" />
        <button type="submit" className="md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-sm font-semibold py-2.5 cursor-pointer">
          <Plus className="w-4 h-4" /> Add Post
        </button>
      </form>

      {error && <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-200">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select value={platformFilter} onChange={(e) => setPlatformFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
              <option value="all">All platforms</option>
              {PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
              <option value="all">All statuses</option>
              <option value="idea">Idea</option>
              <option value="planned">Planned</option>
              <option value="scheduled">Scheduled</option>
              <option value="published">Published</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          {items.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
              No social media posts tracked yet.
            </div>
          ) : (
            items.map((post) => (
              <div key={post.id} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-pink-600 dark:text-pink-400">
                      {post.platform === 'Other' && post.customPlatform ? post.customPlatform : post.platform} · {post.contentType} · {post.scheduledDate} {post.scheduledTime}
                    </div>
                    <h4 className="text-base font-bold text-slate-900 dark:text-white">{post.title}</h4>
                    {post.caption && <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{post.caption}</p>}
                  </div>
                  <button onClick={() => deletePost(post.id)} className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={post.status}
                    onChange={(e) => updatePost(post.id, { status: e.target.value as SocialPostItem['status'] })}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                  >
                    <option value="idea">Idea</option>
                    <option value="planned">Planned</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="published">Published</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                  <input
                    value={urlDrafts[post.id] ?? post.publishedUrl ?? ''}
                    onChange={(e) => setUrlDrafts((p) => ({ ...p, [post.id]: e.target.value }))}
                    placeholder="Published URL (https://...)"
                    className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <button
                    onClick={() => updatePost(post.id, { publishedUrl: urlDrafts[post.id] ?? post.publishedUrl, status: 'published' })}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                  >
                    Save Link
                  </button>
                  {post.publishedUrl && (
                    <a
                      href={post.publishedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Open <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm h-fit">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Platform-Wise Activity</h3>
          {chartData.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">Add posts to view platform statistics.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={chartData}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="total" fill="#ec4899" radius={[6, 6, 0, 0]} name="Total" />
                <Bar dataKey="published" fill="#10b981" radius={[6, 6, 0, 0]} name="Published" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
