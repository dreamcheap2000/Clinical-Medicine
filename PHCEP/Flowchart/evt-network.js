(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PHCEP_EVT_NETWORK = api;
  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', function () {
      api.load(root, document);
    });
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const requiredProfileArrays = [
    'capabilities', 'networkRoles', 'workflowStates', 'toolClasses',
    'angioPropertyChecklist', 'rolloutPhases'
  ];

  function validateProfile(profile) {
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
      throw new Error('EVT network profile must be an object.');
    }
    if (profile.status !== 'draft-planning-only' ||
        profile.officialHospitalApproval !== false ||
        profile.emergencyUse !== false ||
        profile.acceptsPublicPatientData !== false) {
      throw new Error('EVT network profile must remain draft, non-emergency and non-PHI.');
    }
    if (!profile.principalRole || typeof profile.principalRole.title !== 'string' ||
        typeof profile.publicSafety !== 'object') {
      throw new Error('EVT network profile is missing safety or service-lead metadata.');
    }
    for (const key of requiredProfileArrays) {
      if (!Array.isArray(profile[key]) || !profile[key].length) {
        throw new Error(`EVT network profile field ${key} must be a non-empty array.`);
      }
    }
    if (!Array.isArray(profile.branchDirectory)) {
      throw new Error('EVT network branch directory must be an array.');
    }
    for (const branch of profile.branchDirectory) {
      if (branch.publicContact !== null && branch.publicContact !== undefined) {
        throw new Error('Public EVT branch contact information is not allowed.');
      }
      if (branch.verified !== false) {
        throw new Error('Public branch entries must remain unverified planning templates.');
      }
    }
    return profile;
  }

  function serviceSummary(profile) {
    validateProfile(profile);
    const capabilities = profile.capabilities.map(item => `- ${item.title}: ${item.description}`);
    return [
      `${profile.organization} EVT network capability summary — draft only`,
      `Proposed role: ${profile.principalRole.title}`,
      `Status: ${profile.principalRole.appointmentStatus}`,
      '',
      ...capabilities,
      '',
      profile.principalRole.publicDisclaimer,
      profile.publicSafety.notice,
      profile.publicSafety.contactPolicy
    ].join('\n');
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function appendText(parent, tag, text, className) {
    const documentRef = parent.ownerDocument || document;
    const child = documentRef.createElement(tag);
    if (className) child.className = className;
    child.textContent = text;
    parent.appendChild(child);
    return child;
  }

  function renderList(documentRef, id, values, titleKey, detailKey) {
    const list = documentRef.getElementById(id);
    clear(list);
    for (const value of values) {
      const li = documentRef.createElement('li');
      if (titleKey) {
        const title = documentRef.createElement('strong');
        title.textContent = titleKey === 'text' ? value : value[titleKey];
        li.appendChild(title);
        if (detailKey && value[detailKey]) li.appendChild(documentRef.createTextNode(': ' + value[detailKey]));
      } else {
        li.textContent = value;
      }
      list.appendChild(li);
    }
  }

  function render(documentRef, profile) {
    validateProfile(profile);
    documentRef.getElementById('principal-title').textContent = profile.principalRole.title;
    documentRef.getElementById('principal-expertise').textContent = profile.principalRole.expertiseStatement;
    documentRef.getElementById('principal-disclaimer').textContent =
      profile.principalRole.publicDisclaimer + ' ' + profile.principalRole.appointmentStatus;

    const capabilities = documentRef.getElementById('capability-list');
    clear(capabilities);
    for (const item of profile.capabilities) {
      const li = documentRef.createElement('li');
      const title = documentRef.createElement('strong');
      title.textContent = item.title;
      li.appendChild(title);
      li.appendChild(documentRef.createTextNode(' — ' + item.description));
      appendText(li, 'div', item.boundary, 'muted');
      capabilities.appendChild(li);
    }

    const workflow = documentRef.getElementById('workflow-states');
    clear(workflow);
    profile.workflowStates.forEach((item, index) => {
      const card = documentRef.createElement('article');
      card.className = 'workflow-step';
      appendText(card, 'span', String(index + 1), 'step-number');
      appendText(card, 'strong', item.state);
      appendText(card, 'span', item.meaning);
      appendText(card, 'small', item.owner);
      workflow.appendChild(card);
    });

    const roles = documentRef.getElementById('role-cards');
    clear(roles);
    for (const item of profile.networkRoles) {
      const card = documentRef.createElement('article');
      card.className = 'role-card';
      appendText(card, 'h3', item.title);
      appendText(card, 'p', item.summary);
      roles.appendChild(card);
    }

    renderList(documentRef, 'tool-list', profile.toolClasses);
    renderList(documentRef, 'machine-list', profile.angioPropertyChecklist);

    const branchTemplate = documentRef.getElementById('branch-template');
    clear(branchTemplate);
    for (const [key, value] of Object.entries(profile.branchTemplate)) {
      appendText(branchTemplate, 'dt', key);
      appendText(branchTemplate, 'dd', value === null ? 'Not configured' : String(value));
    }

    const phases = documentRef.getElementById('phase-list');
    clear(phases);
    for (const item of profile.rolloutPhases) {
      const card = documentRef.createElement('article');
      card.className = 'phase';
      appendText(card, 'div', item.phase, 'phase-number');
      const body = documentRef.createElement('div');
      appendText(body, 'h3', item.title);
      appendText(body, 'p', item.deliverable);
      card.appendChild(body);
      phases.appendChild(card);
    }

    documentRef.getElementById('footer-version').textContent =
      `${profile.organization} — ${profile.status} — plan ${profile.planVersion} — data ${profile.updatedAt}`;
    return profile;
  }

  async function copySummary(windowRef, documentRef, profile) {
    const text = serviceSummary(profile);
    if (windowRef.navigator.clipboard && windowRef.isSecureContext) {
      await windowRef.navigator.clipboard.writeText(text);
      return;
    }
    const area = documentRef.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    documentRef.body.appendChild(area);
    area.select();
    if (!documentRef.execCommand('copy')) throw new Error('Clipboard copy was not available.');
    area.remove();
  }

  async function load(windowRef, documentRef) {
    try {
      const response = await windowRef.fetch('../data/evt_network.json', { cache: 'no-store' });
      if (!response.ok) throw new Error(`Profile load failed (${response.status}).`);
      const profile = render(documentRef, await response.json());
      documentRef.getElementById('copy-summary').addEventListener('click', async function () {
        const message = documentRef.getElementById('page-message');
        try {
          await copySummary(windowRef, documentRef, profile);
          message.textContent = '已複製非個資服務摘要。';
        } catch (error) {
          message.textContent = error.message;
        }
      });
    } catch (error) {
      const main = documentRef.querySelector('main');
      const alert = documentRef.createElement('div');
      alert.className = 'error';
      alert.textContent = '無法載入 EVT network planning data：' + error.message +
        '。本頁不接受個案資料；請聯絡 PHCEP 維護者。';
      main.prepend(alert);
    }
  }

  return Object.freeze({ validateProfile, serviceSummary, render, load });
}));
