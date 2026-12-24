import 'reflect-metadata';
import { profileActivityLogsApiService } from '@/api/profiles/profile-activity-logs-api.service';
import { AuthenticationContext } from '@/auth-context';
import { PROFILES_ACTIVITY_LOGS_TABLE } from '@/constants';
import { ProfileActivityLogType } from '@/entities/IProfileActivityLog';
import { describeWithSeed } from '@/tests/_setup/seed';

const PROFILE = 'profile-1';
const TYPES = [
  ProfileActivityLogType.PFP_EDIT,
  ProfileActivityLogType.HANDLE_EDIT
];

// The profile is the actor of every entry, never the proxy or the target.
const logs = Array.from({ length: 45 }, (_, i) => ({
  id: `log-${i}`,
  profile_id: PROFILE,
  target_id: null,
  proxy_id: null,
  type: TYPES[i % 2],
  contents: '{}',
  additional_data_1: null,
  additional_data_2: null,
  created_at: new Date(Date.UTC(2026, 0, 1, 0, i))
}));

async function readPages(
  logType: ProfileActivityLogType[],
  includeProfileIdToIncoming: boolean
): Promise<string[][]> {
  const pages: string[][] = [];
  let next = true;
  while (next) {
    const result =
      await profileActivityLogsApiService.getProfileActivityLogsFiltered(
        {
          profileId: PROFILE,
          logType,
          includeProfileIdToIncoming,
          order: 'desc',
          group_id: null,
          pageRequest: { page: pages.length + 1, page_size: 20 }
        },
        { authenticationContext: AuthenticationContext.notAuthenticated() }
      );
    pages.push(result.data.map((log) => log.id));
    next = result.next;
  }
  return pages;
}

describeWithSeed(
  'profile activity log paging',
  { table: PROFILES_ACTIVITY_LOGS_TABLE, rows: logs },
  () => {
    it.each([
      { types: TYPES, includeIncoming: false },
      { types: TYPES, includeIncoming: true },
      { types: TYPES.slice(0, 1), includeIncoming: false },
      { types: TYPES.slice(0, 1), includeIncoming: true }
    ])(
      'fills every page when all entries come from one actor column: $types, include_incoming=$includeIncoming',
      async ({ types, includeIncoming }) => {
        const newestFirst = logs
          .filter((log) => types.includes(log.type))
          .map((log) => log.id)
          .reverse();

        expect(await readPages(types, includeIncoming)).toEqual(
          [0, 20, 40]
            .map((offset) => newestFirst.slice(offset, offset + 20))
            .filter((page) => page.length)
        );
      }
    );
  }
);
