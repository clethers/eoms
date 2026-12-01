// Pure rules for "Change date" on scheduled jobs (no DOM / network, so they can be tested in isolation).
// kind: 'ocular' (inspection) or 'install' (installation), the same keys the Calendar uses.
import { localDateTimeInputValue } from './dateFormat.js';

export const RESCHEDULE_REASON_OTHER = 'Other';
export const RESCHEDULE_REASONS = [
    'Client asked to move', 'Crew not available', 'Materials delayed', 'Weather or site access', RESCHEDULE_REASON_OTHER
];

const RESCHEDULE_ROLES = ['admin', 'customer_care_manager'];
export const canRescheduleRole = (role) => RESCHEDULE_ROLES.includes(role);

// Only work that has not been submitted yet can move.
export const PENDING_STATUSES = {
    ocular: ['ASSIGNED_PENDING_INSPECTION', 'DRAFT'],
    install: ['ASSIGNED_PENDING_INSTALLATION', 'DRAFT']
};
export const COMPLETED_STATUSES = ['APPROVED', 'READY_FOR_INSTALLATION', 'COMMISSIONED'];

// The only job fields the Calendar and the client Details "Scheduled jobs" list read (see getAllSummary).
// Add a field here before using it on those records.
const JOB_FIELDS = ['clientName', 'scheduledDate', 'status', 'deletedAt', 'assignedTeam', 'installationNo'];
export const JOB_SUMMARY_FIELDS = {
    ocular: [...JOB_FIELDS, 'rnNo', 'locationAddress'],
    install: [...JOB_FIELDS, 'ocularId', 'installationAddress']
};

export const isPendingJob = (kind, job) =>
    !!job && !job.deletedAt && (PENDING_STATUSES[kind] || []).includes(job.status);

export const BLOCKED_CLIENT_MESSAGE = "Jobs of cancelled or archived clients can't be rescheduled";

/** Why a job in this status can't move ('' when it can). */
export function statusBlockReason(kind, job) {
    if (isPendingJob(kind, job)) return '';
    return COMPLETED_STATUSES.includes(job && job.status)
        ? "Completed jobs can't be rescheduled"
        : "Only pending jobs can be rescheduled";
}

// Some older records store the linked id as the whole record.
const idOf = (v) => (v && typeof v === 'object' ? v.id : v);
const sameId = (a, b) => {
    const x = idOf(a), y = idOf(b);
    return x !== null && x !== undefined && x !== '' && y !== null && y !== undefined && Number(x) === Number(y);
};
const text = (v) => String(v ?? '').trim();
const leadField = (kind) => (kind === 'ocular' ? 'ocularId' : 'installationId');

/**
 * The client record(s) a job belongs to, strongest link first: the lead's ocularId / installationId,
 * then (installations) the lead holding the same inspection, then Client ID = the job's installation number.
 */
export function linkedLeads(kind, job, leads) {
    const all = leads || [];
    const direct = all.filter(l => sameId(l[leadField(kind)], job.id));
    if (direct.length) return direct;
    if (kind === 'install') {
        const viaInspection = all.filter(l => sameId(l.ocularId, job.ocularId));
        if (viaInspection.length) return viaInspection;
    }
    const no = text(job.installationNo);
    return no ? all.filter(l => text(l.clientId) === no) : [];
}

const isClosedLead = (l) => !!l.deletedAt || l.stage === 'CANCELED';

/** True when every client linked to the job is cancelled or archived (a job with no client is allowed). */
export const isClientBlocked = (linked) => linked.length > 0 && linked.every(isClosedLead);

/** Open linked clients whose timeline follows this job (not one that points at a different job of the same kind). */
export function leadsToSync(kind, job, linked) {
    return linked.filter(l => !isClosedLead(l) && (!idOf(l[leadField(kind)]) || sameId(l[leadField(kind)], job.id)));
}

/** Scheduled (not deleted) jobs belonging to one client, latest schedule first. */
export function jobsForLead(leadId, oculars, installs, leads) {
    const pick = (kind, jobs) => (jobs || [])
        .filter(j => !j.deletedAt && j.scheduledDate && linkedLeads(kind, j, leads).some(l => sameId(l.id, leadId)))
        .map(job => ({ kind, job }));
    return [...pick('install', installs), ...pick('ocular', oculars)]
        .sort((a, b) => String(b.job.scheduledDate).localeCompare(String(a.job.scheduledDate)));
}

/** True for a real local "YYYY-MM-DDTHH:mm" value (the format dispatch stores). */
function isDateTimeValue(v) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return false;
    const d = new Date(v);
    return !isNaN(d.getTime()) && localDateTimeInputValue(d) === v;
}

/** First problem with a change request as { field: 'date'|'reason'|'note', message }, or null when valid. */
export function validateReschedule({ newDateTime, currentDateTime, reason, note, now = new Date() }) {
    const fail = (field, message) => ({ field, message });
    const value = text(newDateTime);
    if (!value) return fail('date', 'Pick the new date and time.');
    if (!isDateTimeValue(value)) return fail('date', 'Enter a valid date and time.');
    if (value === text(currentDateTime).slice(0, 16)) return fail('date', 'That is already the scheduled date.');
    // Compared to the minute, so "right now" is still allowed.
    if (value < localDateTimeInputValue(now)) return fail('date', "The new date and time can't be in the past.");
    if (!RESCHEDULE_REASONS.includes(reason)) return fail('reason', 'Choose a reason.');
    if (reason === RESCHEDULE_REASON_OTHER && !text(note)) return fail('note', 'Add a note for "Other".');
    return null;
}
