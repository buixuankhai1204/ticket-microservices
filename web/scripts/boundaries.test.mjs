import { describe, expect, it } from 'vitest';
import { findViolations } from './boundaries.mjs';

const check = (path, line) => findViolations([{ path, source: line }]);

describe('import boundaries', () => {
  it('rejects every way out of a layer', () => {
    const forbidden = [
      [
        'features/auth/api/a.ts',
        "import { x } from '@/features/events/api/b';",
      ],
      [
        'features/auth/api/a.ts',
        "import type { X } from '../../events/model/b';",
      ],
      ['features/auth/api/a.ts', "export * from '@/app/router';"],
      ['features/auth/api/a.ts', "const x = () => import('../../../main');"],
      [
        'features/auth/api/a.ts',
        "type X = import('@/features/events/model/b').X;",
      ],
      ['shared/lib/money.ts', "import { x } from '@/features/events/api/b';"],
      ['shared/lib/money.ts', "import { App } from '../../app/App';"],
    ];

    for (const [path, line] of forbidden) {
      expect(check(path, line), `${path}: ${line}`).toHaveLength(1);
    }
  });

  it('allows the downward and same-feature imports', () => {
    const allowed = [
      ['app/pages/page.tsx', "import { x } from '@/features/events/api/b';"],
      ['features/auth/components/a.tsx', "import { x } from '../api/b';"],
      [
        'features/auth/components/a.tsx',
        "import { x } from '@/features/auth/model/b';",
      ],
      ['features/auth/api/a.ts', "import { x } from '@/shared/api/http';"],
      ['shared/api/http.ts', "import { x } from '../session/store';"],
      ['features/auth/api/a.ts', "import { z } from 'zod';"],
    ];

    for (const [path, line] of allowed) {
      expect(check(path, line), `${path}: ${line}`).toEqual([]);
    }
  });
});
