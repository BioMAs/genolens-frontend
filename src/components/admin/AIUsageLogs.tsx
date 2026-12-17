'use client';

import { useEffect, useState } from 'react';
import api from '@/utils/api';
import { Bot, RefreshCw, Search } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/cn';

interface AIUsageLog {
  id: string;
  user_id: string;
  user_email: string | null;
  dataset_id: string | null;
  comparison_name: string | null;
  action_type: string;
  model_used: string;
  tokens_used: number;
  was_free: boolean;
  created_at: string;
}

export default function AIUsageLogs() {
  const [logs, setLogs] = useState<AIUsageLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');

  const fetchLogs = async () => {
    try {
      const response = await api.get('/admin/ai-usage', {
        params: { limit: 100 }
      });
      setLogs(response.data);
    } catch (err: unknown) {
      console.error('Failed to fetch AI logs:', err);
    } finally {
      setLoading(false);
    }
  };

  const refreshLogs = () => {
    setLoading(true);
    void fetchLogs();
  };

  useEffect(() => {
    void Promise.resolve().then(fetchLogs);
  }, []);

  const filteredLogs = logs.filter(log => 
    log.user_email?.toLowerCase().includes(filter.toLowerCase()) ||
    log.comparison_name?.toLowerCase().includes(filter.toLowerCase()) ||
    log.action_type.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="bg-surface shadow rounded-control">
      <div className="px-4 py-5 sm:px-6 border-b border-line flex justify-between items-center">
        <div>
          <h3 className="text-title leading-6 font-medium text-primary">
            Recent AI Activity
          </h3>
          <p className="mt-1 max-w-2xl text-body-sm text-secondary">
            Monitor real-time AI model usage and token consumption.
          </p>
        </div>
        <button
          onClick={refreshLogs}
          className="p-2 text-muted hover:text-secondary rounded-pill hover:bg-hover"
          title="Refresh logs"
        >
          <RefreshCw className={cn('h-5 w-5', loading ? 'animate-spin' : '')} />
        </button>
      </div>

      <div className="p-4 border-b border-line bg-surface-2">
        <div className="relative rounded-sm shadow-sm max-w-md">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
            <Search className="h-5 w-5 text-muted" />
          </div>
          <input
            type="text"
            className="block w-full rounded-sm border-strong pl-10 focus:border-brand-primary focus:ring-brand-primary sm:text-body-sm p-2"
            placeholder="Search by user or comparison..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="data-table">
          <thead className="bg-surface-2">
            <tr>
              <th scope="col" className="px-6 py-3 text-left text-caption font-medium text-secondary uppercase tracking-wider">
                User
              </th>
              <th scope="col" className="px-6 py-3 text-left text-caption font-medium text-secondary uppercase tracking-wider">
                Action
              </th>
              <th scope="col" className="px-6 py-3 text-left text-caption font-medium text-secondary uppercase tracking-wider">
                Model / Details
              </th>
              <th scope="col" className="px-6 py-3 text-left text-caption font-medium text-secondary uppercase tracking-wider">
                Cost Type
              </th>
              <th scope="col" className="px-6 py-3 text-left text-caption font-medium text-secondary uppercase tracking-wider">
                Timestamp
              </th>
            </tr>
          </thead>
          <tbody className="bg-surface divide-y divide-line">
            {loading && logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-4 text-center text-body-sm text-secondary">
                  Loading logs...
                </td>
              </tr>
            ) : filteredLogs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-4 text-center text-body-sm text-secondary">
                  No logs found.
                </td>
              </tr>
            ) : (
              filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-hover">
                  <td className="whitespace-nowrap text-body-sm">
                    <div className="font-medium">{log.user_email || 'Unknown User'}</div>
                    <div className="text-caption text-secondary">{log.user_id.substring(0, 8)}...</div>
                  </td>
                  <td className="whitespace-nowrap">
                    <span className={cn(
                            'inline-flex items-center px-2.5 py-0.5 rounded-pill text-caption font-medium',
                            log.action_type === 'interpretation' ? 'bg-accent-soft text-accent-ink' : 'bg-info-soft text-info-ink',
                          )}>
                      {log.action_type === 'interpretation' ? 'Interpretation' : 'Q&A Chat'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap text-body-sm text-secondary">
                    <div className="flex items-center gap-2">
                      <Bot className="h-4 w-4 text-muted" />
                      <span>{log.model_used}</span>
                    </div>
                    {log.comparison_name && (
                      <div className="text-caption mt-1 text-muted">
                        {log.comparison_name}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-body-sm">
                    {log.was_free ? (
                      <span className="text-success-ink font-medium">Free Quota</span>
                    ) : (
                      <span className="text-warning-ink font-bold">Paid Token</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-body-sm text-secondary">
                    {format(new Date(log.created_at), 'MMM d, HH:mm:ss')}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
