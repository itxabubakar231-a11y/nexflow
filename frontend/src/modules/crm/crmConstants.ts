import type {
  CustomerStatus,
  CustomerType,
  FollowUpStatus,
  InteractionType,
  LeadSource,
  LeadStatus,
} from '../../types/api';

export const CUSTOMER_TYPES: CustomerType[] = [
  'Prospect',
  'Active Client',
  'Enterprise',
  'Partner',
  'Other',
];

export const CUSTOMER_STATUSES: CustomerStatus[] = [
  'Active',
  'Onboarding',
  'Inactive',
  'Churned',
];

export const LEAD_STATUSES: LeadStatus[] = [
  'New',
  'Contacted',
  'Interested',
  'Negotiation',
  'Won',
  'Lost',
];

export const LEAD_SOURCES: LeadSource[] = [
  'Inbound',
  'Referral',
  'Outbound',
  'Website',
  'Social',
  'Event',
  'Partner',
  'Other',
];

export const INTERACTION_TYPES: InteractionType[] = [
  'Call',
  'Email',
  'Meeting',
  'Demo',
  'Note',
  'Other',
];

export const FOLLOW_UP_STATUSES: FollowUpStatus[] = [
  'Pending',
  'Completed',
  'Cancelled',
];

export const CUSTOMER_STATUS_BADGE: Record<CustomerStatus, string> = {
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Onboarding: 'bg-[#2563EB]/10 text-[#2563EB] border-[#2563EB]/20',
  Inactive: 'bg-slate-100 text-slate-600 border-slate-200',
  Churned: 'bg-rose-50 text-rose-700 border-rose-200',
};

export const LEAD_STATUS_BADGE: Record<LeadStatus, string> = {
  New: 'bg-[#2563EB]/10 text-[#2563EB] border-[#2563EB]/20',
  Contacted: 'bg-[#22C7D6]/12 text-[#0E9AA8] border-[#22C7D6]/30',
  Interested: 'bg-[#7C6CF2]/12 text-[#7C6CF2] border-[#7C6CF2]/25',
  Negotiation: 'bg-amber-50 text-amber-700 border-amber-200',
  Won: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Lost: 'bg-slate-100 text-slate-600 border-slate-200',
};
