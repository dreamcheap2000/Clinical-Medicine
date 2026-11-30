(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PHCEP_PORTAL = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ROLE_IDS = new Set(['hcp', 'patient', 'family', 'carer']);
  const LAUNCH_KEYS = new Set(['lineSheet', 'screenshotApp']);
  const STAGES = new Set(['portal-live', 'operator-configured', 'internal-only', 'research-only', 'planned']);

  function validatePublicUrl(value) {
    if (typeof value !== 'string' || value.length > 2048 || value !== value.trim()) return false;
    let url;
    try { url = new URL(value); } catch { return false; }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    if (url.hostname === 'lin.ee') {
      return /^\/[A-Za-z0-9_-]+$/.test(url.pathname) && !url.search && !url.hash;
    }
    if (url.hostname === 'line.me') {
      return /^\/R\/ti\/p\/(?:@[A-Za-z0-9_.-]+|[A-Za-z0-9_-]+)$/.test(url.pathname) &&
        !url.search && !url.hash;
    }
    return false;
  }

  function validateRegistry(registry) {
    if (!registry || typeof registry !== 'object' || !Array.isArray(registry.roles) ||
        !Array.isArray(registry.categories) || !Array.isArray(registry.modules)) {
      throw new Error('Invalid PHCEP portal registry.');
    }
    const roles = new Set(registry.roles.map(role => role.id));
    if (!ROLE_IDS.size || [...ROLE_IDS].some(role => !roles.has(role))) {
      throw new Error('PHCEP portal must define HCP, patient, family and carer roles.');
    }
    const modules = new Set();
    for (const module of registry.modules) {
      if (!module || typeof module.id !== 'string' || modules.has(module.id) ||
          !STAGES.has(module.stage) || !Array.isArray(module.allowedRoles) ||
          module.allowedRoles.some(role => !roles.has(role))) {
        throw new Error(`Invalid PHCEP portal module: ${module && module.id}`);
      }
      modules.add(module.id);
      if (module.launches) {
        if (!Array.isArray(module.launches) || module.launches.some(item =>
          !item || !LAUNCH_KEYS.has(item.key) || typeof item.label !== 'string')) {
          throw new Error(`Invalid launcher for ${module.id}.`);
        }
      }
      if (module.action && !['tab', 'workflow', 'external'].includes(module.action.type)) {
        throw new Error(`Unsupported action for ${module.id}.`);
      }
      if (module.action && module.action.type === 'external' &&
          !validatePublicUrl(module.action.target)) {
        throw new Error(`Invalid external action for ${module.id}.`);
      }
    }
    if (!registry.securityNotice ||
        !/(does not authenticate|do not authenticate|不會.*驗證)/i.test(registry.securityNotice)) {
      throw new Error('Portal registry must state that it is not authentication.');
    }
    return registry;
  }

  function modulesForRole(registry, role) {
    validateRegistry(registry);
    if (!ROLE_IDS.has(role)) throw new Error('Unknown PHCEP portal role.');
    return registry.modules.filter(module => module.allowedRoles.includes(role));
  }

  function permissionPreview(registry, role) {
    validateRegistry(registry);
    const definition = registry.roles.find(item => item.id === role);
    if (!definition) throw new Error('Unknown PHCEP portal role.');
    return {
      role: definition.id,
      label: definition.label,
      description: definition.description,
      capabilities: [...definition.futurePermissions]
    };
  }

  function launchAllowed(registry, role, moduleId, launchKey) {
    validateRegistry(registry);
    const module = registry.modules.find(item => item.id === moduleId);
    return !!module && module.allowedRoles.includes(role) &&
      Array.isArray(module.launches) &&
      module.launches.some(item => item.key === launchKey);
  }

  function validateLaunchUrl(key, value) {
    if (!LAUNCH_KEYS.has(key) || typeof value !== 'string' || value.length > 2048 ||
        value !== value.trim()) return false;
    let url;
    try { url = new URL(value); } catch { return false; }
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    if (key === 'lineSheet') {
      const query = [...url.searchParams.entries()];
      const safeQuery = query.length === 0 ||
        query.length === 1 && ((query[0][0] === 'usp' && query[0][1] === 'sharing') ||
          (query[0][0] === 'gid' && /^\d+$/.test(query[0][1])));
      const safeHash = !url.hash || /^#gid=\d+$/.test(url.hash);
      return url.hostname === 'docs.google.com' && !url.port &&
        /^\/spreadsheets\/d\/[A-Za-z0-9_-]{10,}\/(?:edit|view)$/.test(url.pathname) &&
        safeQuery && safeHash;
    }
    if (key === 'screenshotApp') {
      return url.hostname === 'script.google.com' && !url.port &&
        /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname) &&
        !url.search && !url.hash;
    }
    return false;
  }

  function safeLaunches(settings) {
    const value = settings && typeof settings === 'object' ? settings : {};
    const result = {};
    for (const key of LAUNCH_KEYS) {
      if (validateLaunchUrl(key, value[key] || '')) result[key] = value[key];
    }
    return result;
  }

  return Object.freeze({
    validateRegistry,
    modulesForRole,
    permissionPreview,
    launchAllowed,
    validatePublicUrl,
    validateLaunchUrl,
    safeLaunches
  });
}));
