import 'reflect-metadata';
import { AuthenticationContext } from '@/auth-context';
import { DROPS_PARTS_TABLE, DROPS_TABLE } from '@/constants';
import { DropType } from '@/entities/IDrop';
import { RequestContext } from '@/request.context';
import { describeWithSeed } from '@/tests/_setup/seed';
import { anIdentity, withIdentities } from '@/tests/fixtures/identity.fixture';
import { aWave, withWaves } from '@/tests/fixtures/wave.fixture';
import { wsListenersNotifier } from '../ws/ws-listeners-notifier';
import { dropsService } from './drops.api.service';

function aProfile(name: string) {
  return anIdentity(
    {},
    {
      consolidation_key: `0x${name}`,
      profile_id: name,
      primary_address: `0x${name}`,
      handle: name
    }
  );
}

function as(profileId: string): RequestContext {
  return {
    timer: undefined,
    authenticationContext: AuthenticationContext.fromProfileId(profileId)
  };
}

describeWithSeed(
  'live updates about drop boosts',
  [
    withIdentities([
      aProfile('author'),
      aProfile('booster-1'),
      aProfile('booster-2')
    ]),
    withWaves([
      aWave(
        { created_by: 'author', description_drop_id: 'description-drop' },
        { id: 'wave-1', serial_no: 1, name: 'Wave 1' }
      )
    ]),
    {
      table: DROPS_TABLE,
      rows: [
        {
          id: 'drop-1',
          wave_id: 'wave-1',
          author_id: 'author',
          created_at: 1,
          parts_count: 1,
          drop_type: DropType.CHAT
        }
      ]
    },
    {
      table: DROPS_PARTS_TABLE,
      rows: [
        {
          drop_id: 'drop-1',
          drop_part_id: 1,
          content: 'hello',
          wave_id: 'wave-1'
        }
      ]
    }
  ],
  () => {
    let announcedBoosts: number[];

    beforeEach(() => {
      announcedBoosts = [];
      jest
        .spyOn(wsListenersNotifier, 'notifyAboutDropUpdate')
        .mockImplementation(async (drop) => {
          announcedBoosts.push(drop.boosts);
        });
    });

    afterEach(() => jest.restoreAllMocks());

    it('carry the count that includes the new boost', async () => {
      await dropsService.boostDrop('drop-1', as('booster-1'));
      await dropsService.boostDrop('drop-1', as('booster-2'));

      expect(announcedBoosts).toEqual([1, 2]);
    });

    it('carry the count without the removed boost', async () => {
      await dropsService.boostDrop('drop-1', as('booster-1'));
      announcedBoosts = [];

      await dropsService.deleteDropBoost('drop-1', as('booster-1'));

      expect(announcedBoosts).toEqual([0]);
    });
  }
);
