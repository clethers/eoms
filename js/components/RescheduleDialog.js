import { rescheduleJob } from '../services/dataService.js';
import { RESCHEDULE_REASONS, RESCHEDULE_REASON_OTHER, validateReschedule } from '../shared/reschedule.js';
import { escapeHTML } from '../shared/security.js';
import { formatDateTime, localDateTimeInputValue } from '../shared/dateFormat.js';
import { btnContent } from '../shared/icons.js';

/**
 * "Change date" dialog, stacked above the window that opened it.
 * `onSaved(record)` runs after the dialog has closed.
 */
export function openRescheduleDialog({ kind, job, triggerEl, onSaved }) {
    const noun = kind === 'ocular' ? 'inspection' : 'installation';
    const titleId = 'reschedule-title';
    const modal = document.createElement('div');
    modal.style.position = 'fixed';
    modal.style.top = '0'; modal.style.left = '0'; modal.style.width = '100%'; modal.style.height = '100%';
    modal.style.backgroundColor = 'rgba(0,0,0,0.5)';
    modal.style.display = 'flex'; modal.style.justifyContent = 'center'; modal.style.alignItems = 'center';
    modal.style.zIndex = '2100';
    modal.innerHTML = `
        <div role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1"
             style="background: white; padding: 2rem; border-radius: 8px; width: 440px; max-width: 90vw; max-height: 90vh; overflow-y: auto;">
            <h3 id="${titleId}" style="margin-top: 0;">Change ${noun} date</h3>
            <p style="color: #475569;">Current: <strong>${escapeHTML(formatDateTime(job.scheduledDate))}</strong></p>
            <form class="form-stack" novalidate>
                <div class="form-group">
                    <label for="reschedule-date">New date and time *</label>
                    <input type="datetime-local" id="reschedule-date" min="${localDateTimeInputValue()}" required>
                </div>
                <div class="form-group">
                    <label for="reschedule-reason">Reason *</label>
                    <select id="reschedule-reason" required>
                        <option value="">Choose a reason</option>
                        ${RESCHEDULE_REASONS.map(r => `<option value="${escapeHTML(r)}">${escapeHTML(r)}</option>`).join('')}
                    </select>
                </div>
                <div class="form-group">
                    <label for="reschedule-note">Note</label>
                    <textarea id="reschedule-note" rows="2" placeholder="Required if the reason is ${RESCHEDULE_REASON_OTHER}"></textarea>
                </div>
                <p id="reschedule-err" role="alert" style="margin: 0; color: #b91c1c; font-size: 0.85rem;"></p>
                <div class="modal-actions" style="margin-top: 0;">
                    <button type="button" id="reschedule-cancel" style="background: #e2e8f0; color: #333;">${btnContent('x', 'Cancel')}</button>
                    <button type="submit" style="background: var(--brand-green); color: white;">${btnContent('save', 'Save new date')}</button>
                </div>
            </form>
        </div>
    `;

    const dialog = modal.querySelector('[role="dialog"]');
    const form = modal.querySelector('form');
    const inputs = {
        date: modal.querySelector('#reschedule-date'),
        reason: modal.querySelector('#reschedule-reason'),
        note: modal.querySelector('#reschedule-note')
    };
    const errEl = modal.querySelector('#reschedule-err');
    const saveBtn = modal.querySelector('button[type="submit"]');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let saving = false;

    const close = () => {
        document.body.style.overflow = prevOverflow;
        document.removeEventListener('keydown', onKeydown, true);
        if (modal.parentNode) document.body.removeChild(modal);
        if (triggerEl && document.contains(triggerEl)) triggerEl.focus();
    };
    // Capture phase + stopPropagation: the window underneath must not react to Escape / Tab while this is open.
    const onKeydown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (!saving) close();
            return;
        }
        if (e.key === 'Tab') {
            e.stopPropagation();
            const focusable = Array.from(dialog.querySelectorAll('button, input, select, textarea')).filter(el => !el.disabled);
            if (focusable.length === 0) return;
            const first = focusable[0], last = focusable[focusable.length - 1];
            if (!dialog.contains(document.activeElement)) {
                e.preventDefault(); first.focus();
            } else if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
                e.preventDefault(); last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault(); first.focus();
            }
        }
    };
    document.addEventListener('keydown', onKeydown, true);

    modal.addEventListener('click', (e) => { if (e.target === modal && !saving) close(); });
    modal.querySelector('#reschedule-cancel').addEventListener('click', close);

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (saving) return;
        errEl.textContent = '';
        const newDateTime = inputs.date.value;
        const reason = inputs.reason.value;
        const note = inputs.note.value.trim();
        const problem = validateReschedule({ newDateTime, currentDateTime: job.scheduledDate, reason, note });
        if (problem) {
            errEl.textContent = problem.message;
            inputs[problem.field].focus();
            return;
        }
        const cancelBtn = modal.querySelector('#reschedule-cancel');
        saving = true;
        saveBtn.disabled = true;
        cancelBtn.disabled = true;
        saveBtn.innerHTML = btnContent('save', 'Saving…');
        let result;
        try {
            result = await rescheduleJob(kind, job.id, newDateTime, reason, note);
        } catch (err) {
            saving = false;
            saveBtn.disabled = false;
            cancelBtn.disabled = false;
            saveBtn.innerHTML = btnContent('save', 'Save new date');
            errEl.textContent = 'Error changing date: ' + (err && err.message ? err.message : err);
            saveBtn.focus();
            return;
        }
        close();
        if (result.warnings.length) alert(result.warnings.join('\n'));
        try {
            await onSaved(result.record);
        } catch (err) {
            console.error('Refresh after date change failed:', err);
            alert('The date was saved, but this view could not refresh. Reload the page to see it.');
        }
    });

    document.body.appendChild(modal);
    inputs.date.focus();
}
