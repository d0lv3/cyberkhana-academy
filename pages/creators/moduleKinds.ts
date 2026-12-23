import {
  getCreatorOSModules, getOSModuleById, saveOSModule, deleteOSModule,
  getCreatorStandaloneModules, getStandaloneModuleById, saveStandaloneModule, deleteStandaloneModule,
} from '../../services/creatorDataService';

/** Shared module authoring, with independent catalogs and permissions. */
export const MODULE_STUDIOS = {
  os: {
    bucket: 'os-modules', permission: 'os-modules', category: 'operating-systems',
    route: '/creators/os-modules', noun: 'OS Module', color: '#f3a43a',
    title: { en: 'OS & Modules', ar: 'أنظمة التشغيل والوحدات' },
    description: {
      en: 'Publish modules in Operating Systems, with the option to include them in the Modules hub.',
      ar: 'انشر وحدات في أنظمة التشغيل مع إمكانية عرضها في مركز الوحدات.',
    },
    getAll: getCreatorOSModules, getById: getOSModuleById, save: saveOSModule, remove: deleteOSModule,
  },
  standalone: {
    bucket: 'standalone-modules', permission: 'modules', category: 'general',
    route: '/creators/modules', noun: 'Module', color: '#34d399',
    title: { en: 'Modules', ar: 'الوحدات' },
    description: { en: 'Publish standalone modules in the Modules hub.', ar: 'انشر وحدات مستقلة في مركز الوحدات.' },
    getAll: getCreatorStandaloneModules, getById: getStandaloneModuleById, save: saveStandaloneModule, remove: deleteStandaloneModule,
  },
} as const;

export type ModuleKind = keyof typeof MODULE_STUDIOS;
