# SV CRM — Complete Platform, RBAC, Dynamic Queue & 8-Object Workflow Blueprint

> **Updated:** 2026-12-12 · **Scope:** 8 CRM Objects · 4-Role RBAC (9 QA Accounts across Set 1 & Set 2) · 3 Dynamic Allocation Queues & 15m/48h SLA Engine · Cloud Firestore (20 Collections, 82 Seed Docs)

This reference blueprint documents the live architecture, role permissions, allocation queues, end-to-end Campaign-to-Closed-Won lifecycle, Cloud Firestore schema, and all 8 Salesforce-standard CRM object workflows implemented in **SV CRM**.

---

## Part A — End-to-End Lifecycle (Campaign → Opportunity Closed Won)

1. **Campaign Creation (Super Admin / Admin):** Create a Campaign (`Planned` → `In Progress`, `IsActive = true`, Budgeted Cost in INR).
2. **Lead Capture & Auto-Queue (All Roles / Webhooks / CSV / Web-to-Lead):** Capture Lead tagged with `Campaign__c` and `Course__c`. The Dynamic Allocation Engine routes the Lead across 3 specialized Queues with IST shift/capacity balancing and starts a **15-minute First-Touch SLA**.
3. **Counsellor Outreach & Demo Confirmation (Counsellor):** Send WhatsApp template (auto-moves Lead to `Working - Contacted`), check `First-Interaction Basic Verification Completed`, save Discussion Comments, and click `Confirm Demo` (`Demo Confirmed`).
4. **Lead Conversion & Automatic Admin Handoff (Counsellor / Admin / Super Admin):** Convert Lead into **Account + Contact + Opportunity** (blocked for `Sales Executive`). When converted by a Counsellor, Opportunity ownership is **automatically handed off to Admin (`Priya Sundaram`)** while Counsellor keeps Read-Only visibility.
5. **Opportunity Pipeline & Closed Won (Admin / Super Admin):** Progress Opportunity across the 11-stage Kanban/Path to **`Closed Won` (100% Probability)** — auto-promoting Account to `Customer - Direct`, creating a `Student Onboarding & Batch Allocation` Task, and approving any linked Referrer reward.
6. **Live Campaign ROI Attribution:** Opening the source Campaign displays live **`Campaign Attribution`** rollups linking the Converted Lead and Closed Won Opportunity revenue (INR).

---

## Part B — 4-Role Access Control (RBAC) Matrix & 2-Set QA Accounts

| Role | Profile | Visible Modules | Core Capabilities | Enforced Guardrails | QA Tester Accounts (Set 1 & Set 2) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Super Admin** | System Administrator | All 15 Tabs (Home, Leads, Contacts, Accounts, Opportunities, Campaigns, Referrals, Tasks, WhatsApp & Leads, Courses, Reports, Dashboards, Queues & SLA, Users, Setup + Firestore) | Full CRUD across all 8 objects, Lead Conversion, Opportunity Closing, Referral Payout Approvals, User Provisioning (all 4 roles), Setup Console (11 modules), Cloud Firestore Seeding & Live Schema Explorer. | Unrestricted governance; owns Firestore admin bootstrap & terminal-state override authority. | Set 1: Rajesh Sharma (rajesh.sharma@svprofessionals.in) · Set 2: Vikram Malhotra (vikram.malhotra@svprofessionals.in) |
| **Admin** | Operations Admin | 14 Operational Tabs (All modules except Setup Gear & Referrals) | Full CRUD on Leads, Contacts, Accounts, Opportunities (11-stage Kanban & Closed Won/Lost), Campaigns, Tasks, Courses, Reports, Dashboards, WhatsApp Lead Automation Hub, Dynamic Queues & SLA Sweep, User Provisioning (non-Super Admin). | Referrals & Payouts hidden; Setup Console blocked; cannot create, edit, or assign Super Admin role. | Set 1: Priya Sundaram (priya.s@svprofessionals.in) · Set 2: Deepak Menon (deepak.menon@svprofessionals.in) |
| **Counsellor** | Admissions Counsellor | 7 Counselling Tabs (Home, Leads, Contacts, Accounts, Opportunities [Read-Only], Tasks, WhatsApp Inbox) | Claim & counsel assigned Leads, send WhatsApp templates, check Basic Verification, log Discussion Notes, Confirm Demo, and Convert Leads into Account + Contact + Opportunity. | Strict Read-Only Opportunity Lock (cannot edit or close deals); Lead Conversion automatically hands Opportunity ownership to Admin (Priya Sundaram); WhatsApp Lead Automation Hub, Campaigns, Reports, Queues, Users & Setup hidden. | Set 1: Amitabh Verma (amitabh.v@svprofessionals.in) · Set 2: Neha Kulkarni (neha.k@svprofessionals.in) + Rohan Deshmukh (rohan.d@svprofessionals.in) |
| **Sales Executive** | Sales Executive | 2 Isolated Tabs (Home & Leads only) | Create, view, and update Leads; log calls/notes; qualify Leads from Open - Not Contacted through Working - Contacted and Demo Confirmed; Leads-only Global Search & Quick Create. | Strict Leads-only isolation (all other modules hidden); blocked from Closed - Converted across Path, Guidance Bar, Kanban, and Bulk Stage (Access Restricted guard); zero access to Opportunities, Contacts, Accounts, Campaigns, WhatsApp, or Reports. | Set 1: Ananya Iyer (ananya.i@svprofessionals.in) · Set 2: Siddharth Nair (siddharth.nair@svprofessionals.in) |

---

## Part C — Dynamic Allocation Queues & 15m / 48h SLA Escalation Engine

| Queue Name | Assignment Mode | Routing Criteria | Members, Weights & IST Shifts | SLA & Overflow Policy |
| :--- | :--- | :--- | :--- | :--- |
| **Analytics & Tech Social Queue (Priority 1)** | LeastLoad Balancing | Campaigns cmp-1/cmp-2 · Data Analytics & Software/Tech · Facebook, Instagram, Google Ads | Amitabh Verma (08:00–21:00 Mon-Sat, Cap 12), Neha Kulkarni (24x7 All Days, Cap 12), Rohan Deshmukh (10:00–22:00 Mon-Sat, Cap 10) | 15m First-Touch SLA · 48h Stale Escalation · Overflow: Reassign Next Available Counsellor (Fallback Admin: Priya Sundaram) |
| **Finance & Leadership Queue (Priority 2)** | WeightedCapacity Balancing | Campaigns cmp-4/cmp-5 · Finance & Accounts, Leadership · LinkedIn Lead Gen | Rohan Deshmukh (Weight 3, Cap 10), Amitabh Verma (Weight 2, Cap 12), Neha Kulkarni (Weight 1, 24x7, Cap 12) | 15m First-Touch SLA · 48h Stale Escalation · Overflow: Reassign Next Available Counsellor (Fallback Admin: Priya Sundaram) |
| **HR, Marketing & Referral Pool (Priority 3)** | QueueClaiming Pool + Round-Robin Fallback | Campaigns cmp-3/cmp-6 · HR Management, Digital Marketing · Referral, WhatsApp, Website, Walk-in (Catch-all) | Neha Kulkarni (Cap 12), Amitabh Verma (Cap 12), Rohan Deshmukh (Cap 10) | 15m Claim Timeout · Unclaimed leads visible in Queue Claim Pool banner on Leads list & auto-escalate on SLA Sweep |

---

## Part D — Cloud Firestore Persistence & Security Architecture

- **Storage Engine:** Cloud Firestore (**20 collections**, **82 idempotent dummy records** via **Load Dummy Data to Firestore** & **Firestore Schema & Live Data Explorer**).
- **Authentication Model:** Firebase Client SDK (v11 modular) with Google Sign-In (verified email) + in-app 4-role Profiles, Permission Sets & Role Switcher.
- **Security Rules:** Hardened firestore.rules enforcing authenticated verified email, firebaseOwnerUid binding, serverTimestamp() createdAt/updatedAt invariants, schema hasOnly validation, and terminal-state locks.
- **Provisioned Collections:** `crm_roles`, `crm_profiles`, `crm_permission_sets`, `crm_users`, `crm_courses`, `crm_campaigns`, `crm_referrers`, `crm_accounts`, `crm_contacts`, `crm_leads`, `crm_opportunities`, `crm_referrals`, `crm_tasks`, `crm_whatsapp_templates`, `crm_whatsapp_messages`, `crm_allocation_queues`, `crm_sla_policies`, `crm_sla_events`, `crm_audit_logs`, `crm_meta`.

---

## Part E — Standard Salesforce 8-Object Workflows & Automation Specs

### 1. Lead (Lead) Workflow
- **Lifecycle Path Field**: `Status` (5 Stages)
- **Summary**: 5-stage Salesforce Lead qualification & demo conversion funnel from Campaign / Social Media intake through Dynamic Queue & 15m SLA routing, Counsellor WhatsApp outreach, Basic Verification, discussion notes, and Demo Confirmed conversion into Account + Contact + Opportunity.
- **Assignment Strategy**: Live 3-Queue Dynamic Allocation Engine (Analytics & Tech Social Queue [LeastLoad], Finance & Leadership Queue [WeightedCapacity], HR/Marketing & Referral Pool [QueueClaiming]) with IST shift & capacity checks, 15m first-touch / 48h stale SLA escalation, and Queue Claim Pool.
- **Entry Trigger**: Campaign-tagged Meta/LinkedIn/Google Ads Lead Automation Hub, Quick Create (+ New Lead), CSV Import Wizard, or Web-to-Lead Form.
- **Exit / Terminal Outcome**: After student confirms and joins Demo (Demo Confirmed), Closed - Converted (Counsellor/Admin/Super Admin only; blocked for Sales Executive) creates Account, Contact, and Opportunity with automatic Counsellor → Admin handoff to Priya Sundaram; Closed - Not Converted captures mandatory Unqualified Reason.

| Step | Stage / Status | SLA / Target | Stage Guidance | Automated Actions |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Open - Not Contacted** | 15 mins (Hot) / 4 hrs | Verify candidate +91 mobile & email, check tagged Social Media Campaign & Training Type, and make first Phone Call / WhatsApp outreach. | Route via 3 Dynamic Counsellor Allocation Queues (capacity, shift & load-balancing); Send real-time Lead Assigned Alert & Bell Notification to assigned Counsellor; Auto-reassign or escalate if configurable First-Response SLA (15m / 4h) is missed |
| 2 | **Working - Contacted** | 48 hrs counselling SLA | Counsellor connects via Phone Call & WhatsApp, completes Basic Verification, updates CRM Discussion Comments, and schedules follow-up / next-reach Tasks. | Record Basic Verification check & append Counsellor Discussion Comments in CRM; Create Counselling & Fee Walkthrough follow-up Task (+2 days); Auto-escalate to Admin if configurable Counselling SLA (48h) breaches |
| 3 | **Demo Confirmed** | Demo batch scheduled | Student confirmed joining the Demo! Update CRM Discussion Comments with batch/slot details. Once the student actually joins the Demo, convert Lead to Opportunity. | Create "Confirm Demo Attendance & Convert Lead" follow-up Task (+1 day); When student joins Demo, click Convert Lead -> hands off Opportunity to Admin / Super Admin |
| 4 | **Closed - Converted** | Converted to Opp | Student joined the Demo! Lead converted into Account, Contact, and Opportunity routed to Admin / Super Admin for batch closing (Closed Won / Closed Lost / On Hold). | Launch Salesforce Lead Conversion Wizard automatically; Hand off converted Opportunity ownership to Admin / Super Admin & notify them; Set IsConverted = true and stamp ConvertedDate |
| 5 | **Closed - Not Converted** | Closed | Record the exact Unqualified / Lost Reason (High Fee, Joined Competitor, Not Reachable) for Campaign ROI attribution. | Require Unqualified Reason on Path completion; Auto-close remaining open follow-up Tasks for this Lead |

### 2. Opportunity (Opportunity) Workflow
- **Lifecycle Path Field**: `StageName` (11 Stages)
- **Summary**: 11-stage Salesforce Admissions & Corporate Revenue Pipeline with intermediate discovery stages, On Hold pause option, and Admin / Super Admin batch enrolment closing (Closed Won / Closed Lost).
- **Assignment Strategy**: Routed automatically upon Counsellor Lead Conversion to Admin (Priya Sundaram / Deepak Menon) or Super Admin (Rajesh Sharma / Vikram Malhotra) for batch onboarding and closing. Counsellors retain strict Read-Only visibility; Sales Executives have zero access.
- **Entry Trigger**: Created automatically when Counsellor/Admin converts a Demo-joined Lead, or directly by Admin/Super Admin via + New Opportunity.
- **Exit / Terminal Outcome**: Closed Won (100% — Fee Paid & Joined Batch) triggers Student Onboarding Task, promotes Account to Customer - Direct, updates live Campaign Attribution ROI & approves Referrer reward; On Hold keeps deal open; Closed Lost captures mandatory Loss Reason.

| Step | Stage / Status | SLA / Target | Stage Guidance | Automated Actions |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Prospecting** | 24 hrs initial discovery | Review candidate profile or corporate inquiry, confirm primary Contact & Account association, and verify target course batch. | Set Probability = 10% and Forecast Category = Pipeline; Stamp NextStep = "Complete Qualification & Academic Fit Check" |
| 2 | **Qualification** | 48 hrs academic & budget fit | Validate academic prerequisites, work experience, and learning goals; confirm target batch start date and fee budget. | Set Probability = 10% and Forecast Category = Pipeline; Create Needs Analysis & Career Mapping Task (+2 days) |
| 3 | **Needs Analysis** | 3 days career counselling | Conduct detailed 1-on-1 syllabus walkthrough, map career outcomes, and identify scholarship or EMI financing needs. | Set Probability = 20% and Forecast Category = Pipeline; Update NextStep = "Invite to Masterclass / Faculty Demo Session" |
| 4 | **Value Proposition** | 5 days demo & placement ROI | Share placement track record, alumni testimonials, and live project portfolio; host faculty demo or sample lecture. | Elevate Probability = 50% and Forecast Category = Best Case; Recalculate Expected Revenue (Amount × 50%) |
| 5 | **Id. Decision Makers** | 3 days stakeholder alignment | Identify co-sponsors (parents for students, L&D / HR heads for corporate batches) and schedule joint alignment call. | Elevate Probability = 60% and Forecast Category = Best Case; Update NextStep = "Conduct Parent / Corporate Sponsor Review" |
| 6 | **Perception Analysis** | 48 hrs objection resolution | Address curriculum, timing, or placement support questions and confirm preferred study mode (Online / Classroom / Hybrid). | Elevate Probability = 70% and Forecast Category = Best Case; Update NextStep = "Generate Formal Offer & Fee Quote" |
| 7 | **Proposal/Price Quote** | 24 hrs quote dispatch | Send official admission offer letter, fee breakdown, and installment/loan options via Email and WhatsApp. | Elevate Probability = 75% and Forecast Category = Commit; Auto-create Task: "Follow up on Admission Offer & Fee Quote" (+2 days) |
| 8 | **Negotiation/Review** | 48 hrs closing window | Finalize scholarship approval or EMI sanction, verify seat reservation, and collect registration payment link confirmation. | Elevate Probability = 90% and Forecast Category = Commit; Auto-create High-Priority Task: "Collect Registration Fee & Seat Confirmation" (+1 day) |
| 9 | **On Hold** | Paused / Next Batch Follow-Up | Student needs additional time (salary credit, semester exams, or relocation) before joining the batch. Keep Opportunity open for Admin follow-up. | Set Probability = 25%, Forecast Category = Pipeline, IsClosed = false; Stamp NextStep = "Follow up for next batch intake & clear enrollment blocker" |
| 10 | **Closed Won** | Batch Fee Paid & Enrolled | Student paid fee & joined batch! Admin/Super Admin verifies fee receipt, triggers LMS & batch onboarding task, updates Campaign ROI, and approves Referrer reward. | Set Probability = 100%, Forecast Category = Closed, IsClosed = true, IsWon = true; Create "Student Onboarding & Batch Allocation" Task & promote Account Type to Customer - Direct; Increment Campaign Enrolments Count & auto-approve linked Referrer reward |
| 11 | **Closed Lost** | Not Joined | Student did not join the batch. Record mandatory Loss Reason (High Fee, Joined Competitor, Schedule Clash) for pipeline diagnostics and re-nurture. | Set Probability = 0%, Forecast Category = Omitted, IsClosed = true, IsWon = false; Require Loss_Reason__c and auto-close remaining open Opportunity Tasks |

### 3. Account (Account) Workflow
- **Lifecycle Path Field**: `Type` (4 Stages)
- **Summary**: Standard Salesforce Account lifecycle tracking Learner Families, Colleges/Universities, and Corporate Hiring/Training Partners.
- **Assignment Strategy**: Assigned to Account Owner (Admin, Super Admin, or Counsellor managing the institution/family). Hidden from Sales Executive.
- **Entry Trigger**: Created automatically during Lead Conversion or directly via + New Account.
- **Exit / Terminal Outcome**: Automatically transitions from Prospect to Customer - Direct when a linked Opportunity is marked Closed Won.

| Step | Stage / Status | SLA / Target | Stage Guidance | Automated Actions |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Prospect** | Initial Institution / Family Profile | Capture corporate partner, college/university, or individual family details, primary billing city, and decision-maker contacts. | Auto-derive Industry from Account Category (College/University -> Education, Corporate -> Technology); Create "Account Discovery & Stakeholder Mapping" Task on creation |
| 2 | **Customer - Direct** | Active Enrolled Customer | Active paying learner family or corporate client with one or more enrolled Opportunities. Maintain ongoing retention & upsell check-ins. | Auto-promoted when a child Opportunity reaches Closed Won; Create "Customer Onboarding & Batch Welcome Check-In" Task |
| 3 | **Channel Partner / Reseller** | Academic / Placement Partner | College MoU partner, campus placement cell, or referral partner feeding regular student cohorts into SV programs. | Create "Quarterly Campus / Partner MoU Review" Task (+7 days); Track partner-referred Contacts and Opportunities under Related Lists |
| 4 | **Technology Partner** | Strategic Ecosystem Partner | Hiring partner, certification body, or LMS/cloud ecosystem partner collaborating on capstones and hiring drives. | Log strategic partnership alignment in Audit Trail |

### 4. Contact (Contact) Workflow
- **Lifecycle Path Field**: `Contact_Type__c` (4 Stages)
- **Summary**: 360° stakeholder lifecycle covering enrolled Students, Parents/Sponsors, Corporate HR leaders, and College Representatives.
- **Assignment Strategy**: Inherits Lead Owner upon conversion or matches parent Account Owner. Hidden from Sales Executive.
- **Entry Trigger**: Created via Lead Conversion Wizard or directly via + New Contact.
- **Exit / Terminal Outcome**: Creates role-specific onboarding or stakeholder coordination Task and links all Opportunities & WhatsApp logs.

| Step | Stage / Status | SLA / Target | Stage Guidance | Automated Actions |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Student** | 24 hrs welcome & orientation | Primary learner profile created via Lead Conversion or direct intake. Confirm WhatsApp number, email, and enrolled course batch. | Auto-compute full Name (FirstName + LastName) and link to parent Account; Create "Learner Orientation & LMS Portal Verification" Task |
| 2 | **Parent** | Fee & scholarship alignment | Financial sponsor or parent co-decision maker linked to the learner’s Family Account. | Link to Family Account for consolidated fee & installment communication |
| 3 | **Corporate HR** | B2B training & placement point of contact | HR manager or L&D leader sponsoring corporate upskilling batches or hiring SV graduates. | Create "Corporate L&D / Hiring Requirement Sync" follow-up Task |
| 4 | **College Representative** | Campus seminar & MoU coordinator | Dean, HOD, or Training & Placement Officer coordinating campus seminars and student workshops. | Create "Campus Seminar & Batch Coordination" Task |

### 5. Campaign (Campaign) Workflow
- **Lifecycle Path Field**: `Status` (4 Stages)
- **Summary**: 4-stage Salesforce Marketing Campaign lifecycle tracking Planned -> In Progress -> Completed / Aborted with automated IsActive derivation and live Lead/Opportunity/Won Revenue Attribution.
- **Assignment Strategy**: Owned and managed by Admin (Priya Sundaram / Deepak Menon) or Super Admin (Rajesh Sharma / Vikram Malhotra).
- **Entry Trigger**: Created via + New Campaign for Digital Ads, Webinars, College Seminars, or Referral Drives.
- **Exit / Terminal Outcome**: In Progress sets IsActive = true and tracks live Campaign Attribution (Leads, Converted Leads, Opportunities & Won Revenue); Completed/Aborted sets IsActive = false and triggers ROI review.

| Step | Stage / Status | SLA / Target | Stage Guidance | Automated Actions |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Planned** | Pre-launch setup | Define campaign budget (INR), target channel (Digital Ads, Webinar, College Seminar, Referral Drive), UTM parameters, and launch dates. | Set IsActive = false until campaign moves to In Progress; Map Channel_Type__c to standard Salesforce Campaign Type |
| 2 | **In Progress** | Live lead capture & attribution | Campaign is live! Incoming Leads with matching Campaign__c automatically increment Leads in Campaign and track cost-per-lead. | Automatically set IsActive = true; Create "Campaign Launch QA & UTM Tracking Verification" Task |
| 3 | **Completed** | Final ROI & cost-per-enrolment review | Campaign concluded. Review total Leads generated, Converted Leads, Enrolments Count, and Actual Cost vs. Budgeted Cost. | Automatically set IsActive = false; Create "Campaign Post-Mortem & Marketing ROI Audit" Task |
| 4 | **Aborted** | Paused / Cancelled | Campaign halted prior to completion. Document reason in Description and reallocate remaining budget. | Automatically set IsActive = false and close open Campaign Tasks |

### 6. Referrer (Referrer) Workflow
- **Lifecycle Path Field**: `Referrer_Type__c` (4 Stages)
- **Summary**: Ambassador & Partner Referral workflow with automatic Referral Code generation, Lead attribution, and automated reward approval upon Opportunity Closed Won.
- **Assignment Strategy**: Managed exclusively by Super Admin (Rajesh Sharma / Vikram Malhotra) overseeing ambassador rewards & payouts.
- **Entry Trigger**: Created via + New Referrer for Students, Alumni, Staff, or Channel Partners.
- **Exit / Terminal Outcome**: When a referred Lead converts and its Opportunity reaches Closed Won, the Referral status advances to Approved and increments Total_Earned__c.

| Step | Stage / Status | SLA / Target | Stage Guidance | Automated Actions |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Student** | ₹5,000 – ₹8,000 per enrolled referral | Current SV learner referring classmates or peers using their unique Referral_Code__c. | Auto-generate unique Referral_Code__c and shareable Referral_Link__c on creation; Track pending & approved payouts in Referrals related list |
| 2 | **Alumni** | ₹8,000 – ₹10,000 per enrolled referral | Graduated SV alumni referring colleagues from their workplace or professional network. | Auto-approve Referral reward when referred Opportunity reaches Closed Won; Update Total_Referrals__c and Total_Earned__c (INR) |
| 3 | **Staff** | Internal referral attribution | Faculty member or internal staff referring prospective learners to SV programs. | Attribute Lead & Opportunity source to Partner Referral |
| 4 | **Partner** | Partner commission payout | External educational consultant, career coach, or training partner referring candidates under revenue-share terms. | Generate partner payout audit log on reward approval |

### 7. Course (Course) Workflow
- **Lifecycle Path Field**: `Training_Mode__c` (3 Stages)
- **Summary**: Academic catalog workflow managing Online, Classroom, and Hybrid certification programs, fee structures (INR), and active intake availability.
- **Assignment Strategy**: Managed by Super Admin & Operations Admin (12 seeded courses across Data Analytics, Finance, Digital Marketing, HR, Software & Tech, and Leadership).
- **Entry Trigger**: Created via Courses & Batches module or + New Course.
- **Exit / Terminal Outcome**: Active courses populate Lead & Opportunity lookups and default expected course fees (INR).

| Step | Stage / Status | SLA / Target | Stage Guidance | Automated Actions |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Online** | National live virtual batches | Live instructor-led online delivery accessible pan-India with weekend and weekday evening batch slots. | Available in Lead & Opportunity Course lookup when Is_Active__c = true |
| 2 | **Classroom** | In-person metro center batches | Hands-on classroom instruction at SV training centers (Mumbai, Bengaluru, Pune, Delhi NCR). | Matches Classroom-preferred Leads during counselling |
| 3 | **Hybrid** | Blended online + weekend immersion | Combines live online weekday sessions with in-person weekend capstone labs and placement bootcamps. | Syncs standard Course_Fee__c as default Opportunity Amount suggestion |

### 8. Task (Task) Workflow
- **Lifecycle Path Field**: `Status` (5 Stages)
- **Summary**: 5-stage Salesforce Activity & Task execution workflow (Not Started -> In Progress -> Waiting -> Deferred -> Completed) driving SLA compliance and Lead/Opportunity progression.
- **Assignment Strategy**: Assigned to Record Owner automatically by Lead Queue/SLA/Opportunity/Campaign workflow rules or manually via Activity Composer.
- **Entry Trigger**: Auto-created by Lead/Opportunity/Campaign/Account workflows or logged manually in Activity Tab.
- **Exit / Terminal Outcome**: Completed sets IsClosed = true, stamps parent Last_Activity_Date__c, and auto-advances Open Leads to Working - Contacted.

| Step | Stage / Status | SLA / Target | Stage Guidance | Automated Actions |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Not Started** | Due on ActivityDate | Task is queued for the assigned counsellor or manager. Prioritize High-priority and Today/Overdue items first. | Set IsClosed = false; derive IsHighPriority = true when Priority = High; Map Activity_Channel__c to standard Salesforce TaskSubtype (Call, Email, Task, ListEmail) |
| 2 | **In Progress** | Active outreach underway | Counsellor has initiated contact or started preparing the deliverable (e.g., custom fee quote or syllabus deck). | Touch parent record Last_Activity_Date__c timestamp |
| 3 | **Waiting on someone else** | Blocked on candidate / finance | Awaiting candidate documents, parent confirmation, or loan/scholarship approval. | Keep task open in Upcoming & Overdue queue with clear blocker notes |
| 4 | **Deferred** | Rescheduled for future batch | Candidate requested follow-up for next month or upcoming intake cycle. Update ActivityDate accordingly. | Retain attribution link to WhoId (Lead/Contact) or WhatId (Account/Opportunity) |
| 5 | **Completed** | Closed | Activity finished! Record CallDisposition / outcome notes so the timeline reflects the interaction. | Automatically set IsClosed = true and move to Past Activity Logs; If Call/WhatsApp on an Open - Not Contacted Lead, auto-advance Lead to Working - Contacted |

---

## Part F — External Third-Party Integration Boundaries

| Integration | Current In-App Behavior | Production Credential Requirement |
| :--- | :--- | :--- |
| **Google Sign-In & Cloud Firestore Live Seeding** | Live Firebase SDK connected; local preview & Load Dummy Data + Schema Explorer active once signed in with verified Google account. | Interactive Google OAuth popup sign-in in browser (Starter Tier project pre-configured with deployed firestore.rules). |
| **Meta WhatsApp Business Cloud API** | In-app WhatsApp Inbox, HSM template insertion, Lead status auto-advance & live message persistence work end-to-end. | Meta Business Phone Number ID, Permanent Access Token & verified Webhook callback for external carrier delivery. |
| **Meta / Google / LinkedIn Lead Ad Webhooks & Web-to-Lead** | Lead Automation Hub webhook simulator & hosted Web-to-Lead test form trigger real deduplication, Dynamic Queue routing & 15m SLA timers. | Production HTTPS webhook endpoint & ad-account webhook subscriptions. |
| **SMTP Email, Payment Gateway (Razorpay), CTI Dialer & LMS Provisioning** | In-app Email/Call logging, fee amount tracking, Closed Won automation, and LMS Onboarding Task auto-creation work end-to-end. | External SMTP/SendGrid API key, Razorpay webhook secret, telephony CTI credentials, and LMS enrollment API. |
