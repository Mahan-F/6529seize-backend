import 'reflect-metadata';
import {
  withLegacyCompetitionGetFacade,
  withoutLegacyCompetitionGetFacade
} from '@/competitions/legacy-competition-get-facade';
import { IDENTITY_SUBSCRIPTIONS_TABLE } from '@/constants';
import {
  ActivityEventAction,
  ActivityEventTargetType
} from '@/entities/IActivityEvent';
import { sqlExecutor } from '@/sql-executor';
import { describeWithSeed } from '@/tests/_setup/seed';
import { aWave, withWaves } from '@/tests/fixtures/wave.fixture';
import { WavesApiDb } from './waves.api.db';

// Two waves tie on two subscribers. The higher wave ID comes first.
const subscribersByWave = {
  'wave-a': 1,
  'wave-b': 4,
  'wave-c': 2,
  'wave-d': 5,
  'wave-e': 2
};
const mostSubscribedFirst = ['wave-d', 'wave-b', 'wave-e', 'wave-c', 'wave-a'];

const repo = new WavesApiDb(() => sqlExecutor);

async function readPage(offset: number): Promise<string[]> {
  const waves = await repo.findMostSubscribedWaves({
    authenticated_user_id: null,
    only_waves_followed_by_authenticated_user: false,
    offset,
    limit: 2,
    eligibleGroups: [],
    pinned: null
  });
  return waves.map((wave) => wave.id);
}

describeWithSeed(
  'most subscribed waves paging',
  [
    withWaves(
      Object.keys(subscribersByWave).map((id) => aWave({}, { id, name: id }))
    ),
    {
      table: IDENTITY_SUBSCRIPTIONS_TABLE,
      rows: Object.entries(subscribersByWave).flatMap(([wave_id, count]) =>
        Array.from({ length: count }, (_, i) => ({
          subscriber_id: `subscriber-${i}`,
          target_id: wave_id,
          target_type: ActivityEventTargetType.WAVE,
          target_action: ActivityEventAction.DROP_CREATED,
          wave_id,
          subscribed_to_all_drops: false
        }))
      )
    }
  ],
  () => {
    it.each([
      { name: 'GET facade', inScope: withLegacyCompetitionGetFacade },
      { name: 'base tables', inScope: withoutLegacyCompetitionGetFacade }
    ])(
      'returns each wave once, most subscribers first ($name)',
      async ({ inScope }) => {
        await inScope(async () => {
          expect([
            await readPage(0),
            await readPage(2),
            await readPage(4)
          ]).toEqual([
            mostSubscribedFirst.slice(0, 2),
            mostSubscribedFirst.slice(2, 4),
            mostSubscribedFirst.slice(4)
          ]);
        });
      }
    );
  }
);
