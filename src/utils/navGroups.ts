/**
 * SV CRM - Logical Navigation Grouping Model
 * Groups CRM modules into clear business categories so top navigation fits without horizontal scrollbars
 * across all roles and viewports, promoting single-item groups automatically for restricted roles.
 */

export type NavItemKey =
  | 'Home'
  | 'Leads'
  | 'Contacts'
  | 'Accounts'
  | 'Opportunities'
  | 'Approvals'
  | 'Campaigns'
  | 'Referrals'
  | 'Tasks'
  | 'Messages'
  | 'Reports'
  | 'Dashboards'
  | 'Courses'
  | 'Queues'
  | 'Users';

export type NavGroupId =
  | 'home'
  | 'sales'
  | 'marketing'
  | 'tasks'
  | 'analytics'
  | 'operations';

export interface NavModuleItem {
  key: NavItemKey;
  label: string;
  description: string;
  hasRecentRecords?: boolean;
}

export interface NavGroupDefinition {
  id: NavGroupId;
  label: string;
  items: NavModuleItem[];
}

export interface VisibleNavDirectEntry {
  kind: 'direct';
  id: NavGroupId;
  item: NavModuleItem;
}

export interface VisibleNavGroupEntry {
  kind: 'group';
  id: NavGroupId;
  label: string;
  items: NavModuleItem[];
}

export type VisibleNavEntry = VisibleNavDirectEntry | VisibleNavGroupEntry;

export const NAV_GROUP_DEFINITIONS: NavGroupDefinition[] = [
  {
    id: 'home',
    label: 'Home',
    items: [
      { key: 'Home', label: 'Home', description: 'Daily workspace & priority queue' },
    ],
  },
  {
    id: 'sales',
    label: 'Sales',
    items: [
      { key: 'Leads', label: 'Leads', description: 'Enquiries & qualification', hasRecentRecords: true },
      { key: 'Contacts', label: 'Contacts', description: 'Candidates & decision makers', hasRecentRecords: true },
      { key: 'Accounts', label: 'Accounts', description: 'Institutes & corporate partners', hasRecentRecords: true },
      { key: 'Opportunities', label: 'Opportunities', description: 'Admissions & deal pipeline', hasRecentRecords: true },
      { key: 'Approvals', label: 'Managers Approval Queue', description: 'Managers queue for Lead discount approvals' },
    ],
  },
  {
    id: 'marketing',
    label: 'Marketing',
    items: [
      { key: 'Campaigns', label: 'Campaigns', description: 'Meta, Google & event campaigns', hasRecentRecords: true },
      { key: 'Referrals', label: 'Referrals', description: 'Partner & alumni referral payouts', hasRecentRecords: true },
      { key: 'Messages', label: 'WhatsApp & Leads', description: 'Cloud API inbox & ad attribution' },
    ],
  },
  {
    id: 'tasks',
    label: 'Tasks & Calendar',
    items: [
      { key: 'Tasks', label: 'Tasks & Calendar', description: 'Follow-ups, calls & schedule' },
    ],
  },
  {
    id: 'analytics',
    label: 'Analytics',
    items: [
      { key: 'Reports', label: 'Reports', description: 'Tabular reports & exports' },
      { key: 'Dashboards', label: 'Dashboards', description: 'Executive KPIs & ROI charts' },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [
      { key: 'Courses', label: 'Courses & Batches', description: 'Catalog, fees & batch schedules' },
      { key: 'Queues', label: 'Queues & SLA', description: 'Lead routing pools & SLA rules' },
      { key: 'Users', label: 'User Management', description: 'Team accounts, roles & access' },
    ],
  },
];

/**
 * Builds the top-level navigation entries visible for the current user's module permissions.
 * - Groups with 0 accessible modules are omitted.
 * - Groups with exactly 1 accessible module are promoted to a direct 1-click tab
 *   (so restricted roles never open a dropdown just to click a single option).
 * - Groups with 2+ accessible modules render as a logical dropdown group.
 */
export function buildVisibleNavEntries(
  canViewModule: (tabKey: string) => boolean
): VisibleNavEntry[] {
  const entries: VisibleNavEntry[] = [];

  for (const group of NAV_GROUP_DEFINITIONS) {
    const allowedItems = group.items.filter(item =>
      item.key === 'Home' ? true : canViewModule(item.key)
    );

    if (allowedItems.length === 0) continue;

    if (allowedItems.length === 1) {
      entries.push({
        kind: 'direct',
        id: group.id,
        item: allowedItems[0],
      });
    } else {
      entries.push({
        kind: 'group',
        id: group.id,
        label: group.label,
        items: allowedItems,
      });
    }
  }

  return entries;
}

/**
 * Returns the active group entry and matched child module for the current activeTab, if any.
 */
export function findActiveNavMatch(
  entries: VisibleNavEntry[],
  activeTab: string
): { entry: VisibleNavEntry; item: NavModuleItem } | null {
  for (const entry of entries) {
    if (entry.kind === 'direct' && entry.item.key === activeTab) {
      return { entry, item: entry.item };
    }
    if (entry.kind === 'group') {
      const matched = entry.items.find(i => i.key === activeTab);
      if (matched) {
        return { entry, item: matched };
      }
    }
  }
  return null;
}

/**
 * Returns a human-readable label for the currently active tab (including non-nav routes like Setup/Firestore).
 */
export function getActiveTabDisplayLabel(entries: VisibleNavEntry[], activeTab: string): string {
  const matched = findActiveNavMatch(entries, activeTab);
  if (matched) {
    return matched.entry.kind === 'group'
      ? `${matched.entry.label} · ${matched.item.label}`
      : matched.item.label;
  }
  if (activeTab === 'Assistant') return 'AI Assistant & WhatsApp Monitor';
  if (activeTab === 'Setup') return 'Setup & Administration';
  if (activeTab === 'Firestore') return 'Firestore Explorer';
  return activeTab;
}
