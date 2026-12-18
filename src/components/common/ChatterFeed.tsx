/**
 * SV CRM - Chatter-Style Feed & Field History Tracking Component
 */

import React, { useState } from 'react';
import { MessageSquare, AtSign, Send, History } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import { formatRelativeTime } from '../../utils/formatters';

interface ChatterFeedProps {
  relatedObjectType: string;
  relatedObjectId: string;
}

export const ChatterFeed: React.FC<ChatterFeedProps> = ({ relatedObjectType, relatedObjectId }) => {
  const { currentUser, showToast, refreshData, dataTick } = useCRM();

  const [postText, setPostText] = useState('');
  const [showMentionPicker, setShowMentionPicker] = useState(false);

  const posts = repository.getChatterPosts(relatedObjectType, relatedObjectId);
  const activeUsers = repository.getUsers().filter(u => u.IsActive);

  const auditLogs = repository.getAuditLogs().filter(
    l => l.objectType === relatedObjectType && l.recordId === relatedObjectId
  );

  const handlePostSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!postText.trim()) return;

    repository.addChatterPost(relatedObjectType, relatedObjectId, postText.trim(), currentUser);
    setPostText('');
    setShowMentionPicker(false);
    showToast('Post Shared', 'Chatter post saved to record feed.', 'info');
    refreshData();
  };

  return (
    <div className="space-y-6" data-tick={dataTick}>
      {/* CHATTER POST COMPOSER */}
      <div className="bg-white rounded-lg border border-[#D8DDE6] p-4 shadow-xs">
        <form onSubmit={handlePostSubmit} className="space-y-3">
          <div className="flex items-start gap-3">
            <img src={currentUser.avatar} alt={currentUser.name} className="w-8 h-8 rounded-full object-cover shrink-0" />
            <div className="flex-1">
              <textarea
                value={postText}
                onChange={e => setPostText(e.target.value)}
                placeholder="Share an update, ask a question, or @mention a team member..."
                rows={3}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded text-xs focus:ring-2 focus:ring-[#1E5BC6] focus:bg-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 relative">
            <div>
              <button
                type="button"
                onClick={() => setShowMentionPicker(prev => !prev)}
                className="text-xs text-[#1E5BC6] font-semibold flex items-center gap-1 hover:underline"
              >
                <AtSign className="w-3.5 h-3.5" />
                <span>Mention User</span>
              </button>

              {showMentionPicker && (
                <div className="absolute left-0 mt-1 w-56 bg-white border border-slate-200 rounded-md shadow-lg py-1 z-20 max-h-48 overflow-y-auto">
                  {activeUsers.map(u => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        setPostText(prev => `${prev}${prev.endsWith(' ') || !prev ? '' : ' '}@${u.Name || u.name} `);
                        setShowMentionPicker(false);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 flex items-center justify-between"
                    >
                      <span className="font-semibold text-slate-800">{u.Name || u.name}</span>
                      <span className="text-[10px] text-slate-400">{u.UserRoleName}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="px-4 py-1.5 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold text-xs rounded shadow-xs flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Share Post</span>
            </button>
          </div>
        </form>
      </div>

      {/* FEED POSTS LIST */}
      <div className="bg-white rounded-lg border border-[#D8DDE6] p-4 shadow-xs space-y-4">
        <h3 className="font-bold text-xs uppercase text-slate-700 tracking-wider flex items-center gap-2 pb-2 border-b border-slate-200">
          <MessageSquare className="w-4 h-4 text-[#1E5BC6]" />
          <span>Chatter Activity & Updates ({posts.length})</span>
        </h3>

        {posts.length === 0 ? (
          <p className="text-xs text-slate-400 italic py-2">No chatter posts on this record yet. Share an update above.</p>
        ) : (
          <div className="space-y-4">
            {posts.map(p => (
              <div key={p.id} className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <img src={p.authorAvatar} alt={p.authorName} className="w-6 h-6 rounded-full object-cover" />
                    <span className="font-bold text-slate-900">{p.authorName}</span>
                  </div>
                  <span className="text-[10px] text-slate-400">{formatRelativeTime(p.timestamp)}</span>
                </div>
                <p className="text-slate-800 leading-relaxed pl-8">{p.content}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* FIELD HISTORY TRACKING */}
      <div className="bg-white rounded-lg border border-[#D8DDE6] p-4 shadow-xs space-y-3">
        <h3 className="font-bold text-xs uppercase text-slate-700 tracking-wider flex items-center gap-2 pb-2 border-b border-slate-200">
          <History className="w-4 h-4 text-purple-600" />
          <span>Field History Tracking</span>
        </h3>

        {auditLogs.length === 0 ? (
          <p className="text-xs text-slate-400 italic py-2">No field modifications recorded yet.</p>
        ) : (
          <div className="space-y-2 divide-y divide-slate-100 text-xs">
            {auditLogs.map(log => (
              <div key={log.id} className="pt-2 flex items-start justify-between text-slate-600">
                <div>
                  <span className="font-bold text-slate-800">{log.userName}</span>
                  <span> modified </span>
                  <span className="font-semibold text-slate-900">{log.fieldChanged || 'Record'}</span>
                  {log.oldValue && <span> from <code className="bg-slate-100 px-1 rounded">{log.oldValue}</code></span>}
                  {log.newValue && <span> to <code className="bg-blue-50 text-[#1E5BC6] px-1 rounded font-bold">{log.newValue}</code></span>}
                </div>
                <span className="text-[10px] text-slate-400 shrink-0 ml-2">{formatRelativeTime(log.timestamp)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
