import { formatDateTime } from './dateFormat.js';
import { escapeHTML, isValidBase64Image } from './security.js';
import { toPhotoList } from './imageCompress.js';
import { getOcularDetails } from './certificates.js';

const OCULAR_PHOTO_SLOTS = [
    ['proposed_layout', 'Proposed Layout'],
    ['tapping_point', 'Tapping Point'],
    ['wiring_conduit', 'Wiring/Conduit Layout'],
    ['ev_charging_location', 'EV Charging Location']
];

// Each slot may hold a single data-URL string (legacy) or an array of them.
function renderPhotoSection(item) {
    const pa = item.photoAttachments;
    if (!pa || typeof pa !== 'object' || Array.isArray(pa)) return '';
    const known = new Set(OCULAR_PHOTO_SLOTS.map(([k]) => k));
    const slots = OCULAR_PHOTO_SLOTS.concat(Object.keys(pa).filter(k => !known.has(k)).map(k => [k, k]));
    const blocks = slots.map(([key, label]) => {
        const list = toPhotoList(pa[key]).filter(isValidBase64Image);
        if (!list.length) return '';
        return `
            <div style="margin-bottom: 0.75rem;">
                <p style="margin-bottom: 0.25rem;"><strong>${escapeHTML(label)}</strong> (${list.length})</p>
                <div style="display: flex; flex-wrap: wrap; gap: 0.5rem;">
                    ${list.map((src, i) => `<img src="${src}" loading="lazy" alt="${escapeHTML(label)} ${i + 1}" style="height: 100px; max-width: 100%; border-radius: 4px; border: 1px solid #ccc;"/>`).join('')}
                </div>
            </div>`;
    }).join('');
    return blocks.trim() ? `<hr style="margin: 1rem 0;" /><h4>Site Photos</h4>${blocks}` : '';
}

function renderFieldRows(rows) {
    return rows.map(([label, value]) => `<p><strong>${escapeHTML(label)}:</strong> ${escapeHTML(value)}</p>`).join('');
}

function renderDetailSections(item) {
    const { site, electrical, materials } = getOcularDetails(item);
    const parts = [];
    if (site.length) parts.push(`<hr style="margin: 1rem 0;" /><h4>Site Details</h4>${renderFieldRows(site)}`);
    if (electrical.length) parts.push(`<hr style="margin: 1rem 0;" /><h4>Electrical Assessment</h4>${renderFieldRows(electrical)}`);
    if (materials.length) {
        parts.push(`<hr style="margin: 1rem 0;" /><h4>Materials Estimate</h4>${renderFieldRows(materials.map(m => [m.name, m.qty]))}`);
    }
    if (item.qaNotes && String(item.qaNotes).trim()) {
        parts.push(`<hr style="margin: 1rem 0;" /><h4>QA Notes</h4><p>${escapeHTML(item.qaNotes)}</p>`);
    }
    return parts.join('');
}

const latestRequest = new WeakMap();

/**
 * Show the summary behind a list row in `target`. List rows have no photos or signatures, so the full record is
 * loaded first; a slower earlier click never replaces a later one. `extraHtml(record)` is appended.
 */
export async function showInspectionSummary(target, id, extraHtml = () => '') {
    const request = (latestRequest.get(target) || 0) + 1;
    latestRequest.set(target, request);
    target.innerHTML = '<p>Loading...</p>';
    let html;
    try {
        const { COLLECTIONS, get } = await import('../services/localDb.js');
        const record = await get(COLLECTIONS.OCULAR_INSPECTIONS, id);
        html = record ? buildInspectionSummaryHtml(record) + extraHtml(record) : '<p>Inspection record not found.</p>';
    } catch (e) {
        html = `<p style="color:red">Error: ${escapeHTML(e.message)}</p>`;
    }
    if (latestRequest.get(target) === request) target.innerHTML = html;
}

export function buildInspectionSummaryHtml(item) {
    if (!item) return '<p>No data available</p>';

    return `
        <div class="inspection-summary">
            <h3>Inspection Summary: ${escapeHTML(item.rnNo || 'N/A')}</h3>
            <p><strong>Client:</strong> ${escapeHTML(item.clientName || 'N/A')}</p>
            <p><strong>Date:</strong> ${escapeHTML(formatDateTime(item.dateTime))}</p>
            <p><strong>Scope:</strong> ${escapeHTML(item.scopeOfWorks || 'N/A')}</p>
            <p><strong>Address:</strong> ${escapeHTML(item.locationAddress || 'N/A')}</p>
            ${renderDetailSections(item)}
            <hr style="margin: 1rem 0;" />
            <h4>Signatures</h4>
            <div style="display: flex; gap: 1rem; margin-top: 1rem;">
                <div>
                    <p>Inspector: ${escapeHTML(item.inspectedByName || 'N/A')}</p>
                    ${item.inspectorSigImg ? `<img src="${item.inspectorSigImg}" style="max-width: 150px; border: 1px solid #ccc;"/>` : ''}
                </div>
                <div>
                    <p>Witness: ${escapeHTML(item.witnessedByName || 'N/A')}</p>
                    ${item.witnessSigImg ? `<img src="${item.witnessSigImg}" style="max-width: 150px; border: 1px solid #ccc;"/>` : ''}
                </div>
            </div>
            ${renderPhotoSection(item)}
        </div>
    `;
}
