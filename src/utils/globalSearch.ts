/**
 * SV CRM - Pure Global Search Engine across Leads, Contacts, and Opportunities
 */

import { Contact, Lead, Opportunity } from '../types/crm';
import { formatINR } from './formatters';

export type SearchObjectScope = 'All' | 'Lead' | 'Contact' | 'Opportunity';

export interface GlobalSearchResultItem {
  id: string;
  objectType: 'Lead' | 'Contact' | 'Opportunity';
  tabKey: 'Leads' | 'Contacts' | 'Opportunities';
  title: string;
  subtitle: string;
  badgeText: string;
  secondaryMeta?: string;
  ownerName?: string;
  score: number;
}

export interface GlobalSearchOutput {
  query: string;
  scope: SearchObjectScope;
  isRecentMode: boolean;
  counts: {
    All: number;
    Lead: number;
    Contact: number;
    Opportunity: number;
  };
  groups: {
    Lead: GlobalSearchResultItem[];
    Contact: GlobalSearchResultItem[];
    Opportunity: GlobalSearchResultItem[];
  };
  items: GlobalSearchResultItem[];
}

export interface GlobalSearchDataset {
  leads: Lead[];
  contacts: Contact[];
  opportunities: Opportunity[];
}

function scoreMatch(queryLower: string, primaryText: string, secondaryFields: Array<string | undefined>): number {
  const titleLower = (primaryText || '').toLowerCase();
  if (titleLower === queryLower) return 100;
  if (titleLower.startsWith(queryLower)) return 85;
  if (titleLower.includes(queryLower)) return 70;

  for (const field of secondaryFields) {
    if (field && field.toLowerCase().includes(queryLower)) {
      return 45;
    }
  }
  return 0;
}

function mapLeadToItem(lead: Lead, score: number): GlobalSearchResultItem {
  const details = [lead.Phone || lead.MobilePhone, lead.Email, lead.City].filter(Boolean).join(' · ');
  return {
    id: lead.id,
    objectType: 'Lead',
    tabKey: 'Leads',
    title: lead.Name || `${lead.FirstName} ${lead.LastName}`.trim(),
    subtitle: details || lead.Company || 'Lead Record',
    badgeText: lead.Status,
    secondaryMeta: lead.CourseName__c || lead.Channel_Source__c || lead.LeadSource,
    ownerName: lead.OwnerName,
    score,
  };
}

function mapContactToItem(contact: Contact, score: number): GlobalSearchResultItem {
  const details = [contact.Phone || contact.MobilePhone, contact.Email, contact.MailingCity].filter(Boolean).join(' · ');
  return {
    id: contact.id,
    objectType: 'Contact',
    tabKey: 'Contacts',
    title: contact.Name || `${contact.FirstName} ${contact.LastName}`.trim(),
    subtitle: details || 'Contact Record',
    badgeText: contact.Contact_Type__c || 'Contact',
    secondaryMeta: contact.AccountName || contact.Course_Interested__c,
    ownerName: contact.OwnerName,
    score,
  };
}

function mapOpportunityToItem(opp: Opportunity, score: number): GlobalSearchResultItem {
  const amountText = formatINR(opp.Amount);
  const details = [opp.AccountName, amountText, opp.CourseName__c].filter(Boolean).join(' · ');
  return {
    id: opp.id,
    objectType: 'Opportunity',
    tabKey: 'Opportunities',
    title: opp.Name,
    subtitle: details || amountText,
    badgeText: opp.StageName,
    secondaryMeta: opp.CloseDate ? `Close: ${opp.CloseDate}` : undefined,
    ownerName: opp.OwnerName,
    score,
  };
}

export function searchLeadsContactsOpportunities(
  query: string,
  scope: SearchObjectScope,
  dataset: GlobalSearchDataset,
  maxPerGroup = 8
): GlobalSearchOutput {
  const trimmed = query.trim();
  const qLower = trimmed.toLowerCase();

  if (!trimmed) {
    const recentLeads = dataset.leads.slice(0, 3).map(l => mapLeadToItem(l, 50));
    const recentContacts = dataset.contacts.slice(0, 3).map(c => mapContactToItem(c, 50));
    const recentOpps = dataset.opportunities.slice(0, 3).map(o => mapOpportunityToItem(o, 50));

    const groups = {
      Lead: scope === 'All' || scope === 'Lead' ? recentLeads : [],
      Contact: scope === 'All' || scope === 'Contact' ? recentContacts : [],
      Opportunity: scope === 'All' || scope === 'Opportunity' ? recentOpps : [],
    };

    return {
      query: trimmed,
      scope,
      isRecentMode: true,
      counts: {
        All: recentLeads.length + recentContacts.length + recentOpps.length,
        Lead: recentLeads.length,
        Contact: recentContacts.length,
        Opportunity: recentOpps.length,
      },
      groups,
      items: [...groups.Lead, ...groups.Contact, ...groups.Opportunity],
    };
  }

  const leadMatches = dataset.leads
    .map(lead => {
      const score = scoreMatch(qLower, lead.Name || `${lead.FirstName} ${lead.LastName}`, [
        lead.Email,
        lead.Phone,
        lead.MobilePhone,
        lead.City,
        lead.Company,
        lead.CourseName__c,
        lead.Status,
        lead.OwnerName,
      ]);
      return score > 0 ? mapLeadToItem(lead, score) : null;
    })
    .filter((item): item is GlobalSearchResultItem => item !== null)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

  const contactMatches = dataset.contacts
    .map(contact => {
      const score = scoreMatch(qLower, contact.Name || `${contact.FirstName} ${contact.LastName}`, [
        contact.Email,
        contact.Phone,
        contact.MobilePhone,
        contact.MailingCity,
        contact.AccountName,
        contact.Course_Interested__c,
        contact.OwnerName,
      ]);
      return score > 0 ? mapContactToItem(contact, score) : null;
    })
    .filter((item): item is GlobalSearchResultItem => item !== null)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

  const oppMatches = dataset.opportunities
    .map(opp => {
      const score = scoreMatch(qLower, opp.Name, [
        opp.AccountName,
        opp.CourseName__c,
        opp.StageName,
        opp.PrimaryContactName__c,
        opp.NextStep,
        opp.OwnerName,
      ]);
      return score > 0 ? mapOpportunityToItem(opp, score) : null;
    })
    .filter((item): item is GlobalSearchResultItem => item !== null)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

  const groups = {
    Lead: scope === 'All' || scope === 'Lead' ? leadMatches.slice(0, maxPerGroup) : [],
    Contact: scope === 'All' || scope === 'Contact' ? contactMatches.slice(0, maxPerGroup) : [],
    Opportunity: scope === 'All' || scope === 'Opportunity' ? oppMatches.slice(0, maxPerGroup) : [],
  };

  return {
    query: trimmed,
    scope,
    isRecentMode: false,
    counts: {
      All: leadMatches.length + contactMatches.length + oppMatches.length,
      Lead: leadMatches.length,
      Contact: contactMatches.length,
      Opportunity: oppMatches.length,
    },
    groups,
    items: [...groups.Lead, ...groups.Contact, ...groups.Opportunity],
  };
}
