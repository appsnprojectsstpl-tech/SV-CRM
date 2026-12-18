/**
 * SV CRM - Salesforce-Style Role Hierarchy, Profiles & Permission Sets Setup Panels
 * No User License required.
 */

import React, { useState } from 'react';
import {
  GitBranch,
  Shield,
  Key,
  Plus,
  Check,
  ChevronRight,
  Users,
  X,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { repository } from '../../data/dataLayer';
import {
  RoleTreeNode,
  USER_MANAGED_OBJECTS,
  buildRoleHierarchyTree,
} from '../../metadata/userManagement';
import { ObjectPermission, ProfileDefinition } from '../../types/crm';

export const RoleHierarchyPanel: React.FC = () => {
  const { currentUser, showToast, refreshData } = useCRM();
  const roles = repository.getRoles();
  const users = repository.getUsers();

  const [isAddRoleOpen, setIsAddRoleOpen] = useState(false);
  const [roleName, setRoleName] = useState('');
  const [parentRoleId, setParentRoleId] = useState(roles[0]?.id || '');
  const [oppAccess, setOppAccess] = useState<'None' | 'Read' | 'Edit'>('Read');
  const [roleDesc, setRoleDesc] = useState('');

  const tree = buildRoleHierarchyTree(roles, users);

  const handleAddRole = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleName.trim()) return;
    const created = repository.createRole(
      {
        Name: roleName.trim(),
        ParentRoleId: parentRoleId || undefined,
        OpportunityAccessForAccountOwner: oppAccess,
        Description: roleDesc,
      },
      currentUser
    );
    showToast('Role Created', `Added role "${created.Name}" to hierarchy.`, 'success');
    setRoleName('');
    setRoleDesc('');
    setIsAddRoleOpen(false);
    refreshData();
  };

  const renderNode = (node: RoleTreeNode, depth = 0) => (
    <div key={node.role.id} className="space-y-2">
      <div
        className={`p-3 rounded-lg border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 ${
          depth > 0 ? 'ml-6 border-l-4 border-l-[#1E5BC6]' : 'bg-blue-50/40 border-[#1E5BC6]/40'
        }`}
      >
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            {depth > 0 && <ChevronRight className="w-3.5 h-3.5 text-[#1E5BC6]" />}
            <span className="font-bold text-slate-900 text-xs">{node.role.Name}</span>
            <span className="font-mono text-[10px] text-slate-400">{node.role.DeveloperName}</span>
            <span className="text-[10px] font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
              Opp Access: {node.role.OpportunityAccessForAccountOwner || 'Read'}
            </span>
          </div>
          {node.role.Description && (
            <p className="text-[11px] text-slate-500">{node.role.Description}</p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded bg-blue-50 text-[#1E5BC6] font-bold text-[11px] flex items-center gap-1">
            <Users className="w-3 h-3" />
            <span>{node.users.length} User{node.users.length === 1 ? '' : 's'}</span>
          </span>
        </div>
      </div>

      {node.users.length > 0 && (
        <div className={`flex flex-wrap gap-1.5 ${depth > 0 ? 'ml-10' : 'ml-4'}`}>
          {node.users.map(u => (
            <span
              key={u.id}
              className="px-2 py-0.5 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-700 font-medium"
            >
              {u.Name} {!u.IsActive ? '(Inactive)' : u.IsFrozen ? '(Frozen)' : ''}
            </span>
          ))}
        </div>
      )}

      {node.children.length > 0 && (
        <div className="space-y-2">{node.children.map(child => renderNode(child, depth + 1))}</div>
      )}
    </div>
  );

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-[#1E5BC6]" />
            <span>Role Hierarchy ({roles.length})</span>
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Salesforce-style reporting hierarchy governing record visibility rollups across managers and counsellors.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddRoleOpen(true)}
          className="px-3.5 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>Add Role</span>
        </button>
      </div>

      <div className="space-y-3">{tree.map(root => renderNode(root, 0))}</div>

      {isAddRoleOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" className="bg-white rounded-lg shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden">
            <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between">
              <h4 className="font-bold text-sm">Add Role to Hierarchy</h4>
              <button type="button" onClick={() => setIsAddRoleOpen(false)} aria-label="Close Add Role Modal">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddRole} className="p-4 space-y-3 text-xs">
              <div>
                <label htmlFor="role-name-input" className="block font-semibold text-slate-700 mb-1">Role Label *</label>
                <input
                  id="role-name-input"
                  type="text"
                  value={roleName}
                  onChange={e => setRoleName(e.target.value)}
                  placeholder="e.g. Regional Team Lead"
                  className="w-full p-2 border border-slate-300 rounded"
                  required
                />
              </div>
              <div>
                <label htmlFor="role-parent-select" className="block font-semibold text-slate-700 mb-1">Reports To</label>
                <select
                  id="role-parent-select"
                  value={parentRoleId}
                  onChange={e => setParentRoleId(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded"
                >
                  <option value="">-- Top Level --</option>
                  {roles.map(r => (
                    <option key={r.id} value={r.id}>{r.Name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="role-opp-access" className="block font-semibold text-slate-700 mb-1">Opportunity Access</label>
                <select
                  id="role-opp-access"
                  value={oppAccess}
                  onChange={e => setOppAccess(e.target.value as any)}
                  className="w-full p-2 border border-slate-300 rounded"
                >
                  <option value="None">None</option>
                  <option value="Read">View all opportunities associated with accounts they own</option>
                  <option value="Edit">Edit all opportunities associated with accounts they own</option>
                </select>
              </div>
              <div>
                <label htmlFor="role-desc-input" className="block font-semibold text-slate-700 mb-1">Description</label>
                <input
                  id="role-desc-input"
                  type="text"
                  value={roleDesc}
                  onChange={e => setRoleDesc(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setIsAddRoleOpen(false)} className="px-3 py-1.5 border border-slate-300 rounded font-semibold">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-1.5 bg-[#1E5BC6] text-white font-bold rounded">
                  Save Role
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const ProfilesPanel: React.FC = () => {
  const { currentUser, showToast, refreshData } = useCRM();
  const profiles = repository.getProfiles();
  const users = repository.getUsers();

  const [selectedProfileId, setSelectedProfileId] = useState(profiles[0]?.id || 'prof-sysadmin');
  const activeProfile = profiles.find(p => p.id === selectedProfileId) || profiles[0];

  const handleToggleObjectPerm = (objKey: string, flag: keyof Omit<ObjectPermission, 'objectKey'>) => {
    if (!activeProfile) return;
    const current = activeProfile.ObjectPermissions[objKey] || {
      objectKey: objKey,
      create: false,
      read: false,
      edit: false,
      delete: false,
      viewAll: false,
      modifyAll: false,
    };
    const nextObjectPermissions = {
      ...activeProfile.ObjectPermissions,
      [objKey]: {
        ...current,
        [flag]: !current[flag],
      },
    };
    repository.updateProfile(activeProfile.id, { ObjectPermissions: nextObjectPermissions }, currentUser);
    showToast('Profile Updated', `Updated ${objKey} ${flag} permission on ${activeProfile.Name}.`, 'success');
    refreshData();
  };

  const handleToggleSystemPerm = (permKey: keyof ProfileDefinition['SystemPermissions']) => {
    if (!activeProfile) return;
    const nextSystem = {
      ...activeProfile.SystemPermissions,
      [permKey]: !activeProfile.SystemPermissions[permKey],
    };
    repository.updateProfile(activeProfile.id, { SystemPermissions: nextSystem }, currentUser);
    showToast('System Permission Updated', `Updated ${permKey} on ${activeProfile.Name}.`, 'success');
    refreshData();
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="border-b border-slate-200 pb-3">
        <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#1E5BC6]" />
          <span>Profiles & Object Permissions (License-Free)</span>
        </h3>
        <p className="text-[11px] text-slate-500 mt-0.5">
          Configure baseline CRUD and system permissions per Profile without any User License restrictions.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="space-y-1.5">
          {profiles.map(p => {
            const count = users.filter(u => (u.ProfileName || u.profile) === p.Name).length;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedProfileId(p.id)}
                className={`w-full text-left p-3 rounded border transition-colors ${
                  activeProfile?.id === p.id
                    ? 'bg-[#1E5BC6] text-white border-[#1E5BC6]'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                }`}
              >
                <p className="font-bold">{p.Name}</p>
                <p className={`text-[10px] mt-0.5 ${activeProfile?.id === p.id ? 'text-blue-100' : 'text-slate-500'}`}>
                  {count} assigned user{count === 1 ? '' : 's'}
                </p>
              </button>
            );
          })}
        </div>

        {activeProfile && (
          <div className="md:col-span-3 space-y-4 border border-slate-200 rounded-lg p-4">
            <div>
              <h4 className="font-bold text-sm text-slate-900">{activeProfile.Name}</h4>
              <p className="text-slate-500">{activeProfile.Description}</p>
            </div>

            <div className="space-y-2">
              <h5 className="font-bold text-[11px] uppercase tracking-wider text-slate-500">System Permissions</h5>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(activeProfile.SystemPermissions) as Array<keyof ProfileDefinition['SystemPermissions']>).map(key => (
                  <label
                    key={key}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded border border-slate-200 bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={activeProfile.SystemPermissions[key]}
                      onChange={() => handleToggleSystemPerm(key)}
                      className="rounded border-slate-300 text-[#1E5BC6]"
                    />
                    <span className="font-semibold text-slate-800">{key}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <th className="p-2">Object</th>
                    <th className="p-2 text-center">Read</th>
                    <th className="p-2 text-center">Create</th>
                    <th className="p-2 text-center">Edit</th>
                    <th className="p-2 text-center">Delete</th>
                    <th className="p-2 text-center">View All</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {USER_MANAGED_OBJECTS.map(objKey => {
                    const perm = activeProfile.ObjectPermissions[objKey];
                    return (
                      <tr key={objKey} className="hover:bg-slate-50">
                        <td className="p-2 font-semibold text-slate-800">{objKey}</td>
                        {(['read', 'create', 'edit', 'delete', 'viewAll'] as const).map(flag => (
                          <td key={flag} className="p-2 text-center">
                            <input
                              type="checkbox"
                              aria-label={`${activeProfile.Name} ${objKey} ${flag}`}
                              checked={Boolean(perm?.[flag])}
                              onChange={() => handleToggleObjectPerm(objKey, flag)}
                              className="rounded border-slate-300 text-[#1E5BC6] cursor-pointer"
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const PermissionSetsPanel: React.FC = () => {
  const { currentUser, showToast, refreshData } = useCRM();
  const permissionSets = repository.getPermissionSets();
  const users = repository.getUsers();

  const [selectedId, setSelectedId] = useState(permissionSets[0]?.id || '');
  const [isNewOpen, setIsNewOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const activeSet = permissionSets.find(ps => ps.id === selectedId) || permissionSets[0];

  const handleToggleUserAssignment = (userId: string) => {
    if (!activeSet) return;
    const target = users.find(u => u.id === userId);
    if (!target) return;
    const existing = target.PermissionSetIds || [];
    const next = existing.includes(activeSet.id)
      ? existing.filter(id => id !== activeSet.id)
      : [...existing, activeSet.id];
    repository.assignPermissionSetsToUser(userId, next, currentUser);
    showToast('Assignment Updated', `Updated "${activeSet.Label}" for ${target.Name}.`, 'success');
    refreshData();
  };

  const handleCreateSet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim()) return;
    const created = repository.createPermissionSet(
      {
        Label: newLabel.trim(),
        Description: newDesc.trim() || 'Custom additive permission set.',
        ObjectPermissions: { Lead: { read: true, edit: true } },
      },
      currentUser
    );
    setSelectedId(created.id);
    setNewLabel('');
    setNewDesc('');
    setIsNewOpen(false);
    showToast('Permission Set Created', `Created "${created.Label}".`, 'success');
    refreshData();
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <Key className="w-4 h-4 text-[#1E5BC6]" />
            <span>Permission Sets ({permissionSets.length})</span>
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Additive permissions assignable to any user across profiles.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsNewOpen(true)}
          className="px-3.5 py-2 bg-[#1E5BC6] hover:bg-[#1849a3] text-white font-bold rounded flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>New Permission Set</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1.5">
          {permissionSets.map(ps => {
            const assignedCount = users.filter(u => (u.PermissionSetIds || []).includes(ps.id)).length;
            return (
              <button
                key={ps.id}
                type="button"
                onClick={() => setSelectedId(ps.id)}
                className={`w-full text-left p-3 rounded border transition-colors ${
                  activeSet?.id === ps.id
                    ? 'bg-[#1E5BC6] text-white border-[#1E5BC6]'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                }`}
              >
                <p className="font-bold">{ps.Label}</p>
                <p className={`text-[10px] font-mono mt-0.5 ${activeSet?.id === ps.id ? 'text-blue-100' : 'text-slate-400'}`}>
                  {ps.Name} · {assignedCount} user{assignedCount === 1 ? '' : 's'}
                </p>
              </button>
            );
          })}
        </div>

        {activeSet && (
          <div className="md:col-span-2 border border-slate-200 rounded-lg p-4 space-y-4">
            <div>
              <h4 className="font-bold text-sm text-slate-900">{activeSet.Label}</h4>
              <p className="text-slate-500 mt-0.5">{activeSet.Description}</p>
            </div>

            <div className="space-y-2">
              <h5 className="font-bold text-[11px] uppercase tracking-wider text-slate-500">
                Manage User Assignments
              </h5>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {users.map(u => {
                  const assigned = (u.PermissionSetIds || []).includes(activeSet.id);
                  return (
                    <label
                      key={u.id}
                      className={`p-2.5 rounded border cursor-pointer flex items-center justify-between gap-2 ${
                        assigned ? 'bg-blue-50/70 border-[#1E5BC6]' : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={assigned}
                          onChange={() => handleToggleUserAssignment(u.id)}
                          className="rounded border-slate-300 text-[#1E5BC6]"
                        />
                        <div className="truncate">
                          <p className="font-semibold text-slate-900 truncate">{u.Name}</p>
                          <p className="text-[10px] text-slate-500 truncate">{u.UserRoleName}</p>
                        </div>
                      </div>
                      {assigned && <Check className="w-3.5 h-3.5 text-[#1E5BC6] shrink-0" />}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {isNewOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" className="bg-white rounded-lg shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden">
            <div className="p-4 bg-[#0B2545] text-white flex items-center justify-between">
              <h4 className="font-bold text-sm">New Permission Set (No License Required)</h4>
              <button type="button" onClick={() => setIsNewOpen(false)} aria-label="Close Permission Set Modal">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSet} className="p-4 space-y-3 text-xs">
              <div>
                <label htmlFor="pset-label-input" className="block font-semibold text-slate-700 mb-1">Label *</label>
                <input
                  id="pset-label-input"
                  type="text"
                  value={newLabel}
                  onChange={e => setNewLabel(e.target.value)}
                  placeholder="e.g. Counsellor Export"
                  className="w-full p-2 border border-slate-300 rounded"
                  required
                />
              </div>
              <div>
                <label htmlFor="pset-desc-input" className="block font-semibold text-slate-700 mb-1">Description</label>
                <input
                  id="pset-desc-input"
                  type="text"
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setIsNewOpen(false)} className="px-3 py-1.5 border border-slate-300 rounded font-semibold">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-1.5 bg-[#1E5BC6] text-white font-bold rounded">
                  Create Permission Set
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
