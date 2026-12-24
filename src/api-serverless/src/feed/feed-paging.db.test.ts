import 'reflect-metadata';
import { activityRecorder } from '@/activity/activity.recorder';
import { feedApiService } from '@/api/feed/feed.api.service';
import { ApiFeedItem } from '@/api/generated/models/ApiFeedItem';
import { AuthenticationContext } from '@/auth-context';
import { DROPS_PARTS_TABLE, DROPS_TABLE } from '@/constants';
import { sqlExecutor } from '@/sql-executor';
import { describeWithSeed } from '@/tests/_setup/seed';
import { anIdentity, withIdentities } from '@/tests/fixtures/identity.fixture';
import { aWave, withWaves } from '@/tests/fixtures/wave.fixture';

const author = anIdentity({});
const wave = aWave({ created_by: author.profile_id! });
const dropIds = Array.from({ length: 25 }, (_, i) => `drop-${i}`);
const replyIds = dropIds.map((id) => `reply-to-${id}`);
const drops = [
  ...[wave.description_drop_id, ...dropIds].map((id) => ({
    id,
    reply_to_drop_id: null
  })),
  ...dropIds.map((id, i) => ({ id: replyIds[i], reply_to_drop_id: id }))
];

async function recordDrop(drop_id: string, parentId?: string) {
  await sqlExecutor.executeNativeQueriesInTransaction((connection) =>
    activityRecorder.recordDropCreated(
      {
        drop_id,
        wave_id: wave.id,
        creator_id: author.profile_id!,
        visibility_group_id: null,
        reply_to: parentId ? { drop_id: parentId, part_id: 1 } : null
      },
      connection
    )
  );
}

function idOf({ item }: ApiFeedItem): string {
  return item.reply?.id ?? item.id;
}

/** Reads the whole feed, starting each page at the last item of the previous one. */
async function readFeed(context: AuthenticationContext): Promise<string[]> {
  const ids: string[] = [];
  let page = await feedApiService.getFeed(
    { serial_no_less_than: null },
    context
  );
  while (page.length) {
    ids.push(...page.map(idOf));
    page = await feedApiService.getFeed(
      { serial_no_less_than: page.at(-1)!.serial_no },
      context
    );
  }
  return ids;
}

describeWithSeed(
  'feed paging',
  [
    withIdentities([author]),
    withWaves([wave]),
    {
      table: DROPS_TABLE,
      rows: drops.map((drop, i) => ({
        ...drop,
        reply_to_part_id: drop.reply_to_drop_id ? 1 : null,
        wave_id: wave.id,
        author_id: author.profile_id,
        created_at: i,
        parts_count: 1
      }))
    },
    {
      table: DROPS_PARTS_TABLE,
      rows: drops.map(({ id }) => ({
        drop_id: id,
        drop_part_id: 1,
        content: 'gm',
        wave_id: wave.id
      }))
    }
  ],
  () => {
    beforeEach(() => {
      process.env.PUBLIC_FEED_WAVES = wave.id;
    });

    afterEach(() => {
      delete process.env.PUBLIC_FEED_WAVES;
    });

    it.each([
      {
        reader: 'their author',
        context: AuthenticationContext.fromProfileId(author.profile_id!)
      },
      {
        reader: 'a signed-out reader',
        context: AuthenticationContext.notAuthenticated()
      }
    ])('shows drops once across pages to $reader', async ({ context }) => {
      for (const id of dropIds) await recordDrop(id);

      expect(await readFeed(context)).toEqual([...dropIds].reverse());
    });

    it('shows replies once across pages', async () => {
      for (let i = 0; i < replyIds.length; i++) {
        await recordDrop(replyIds[i], dropIds[i]);
      }

      expect(await readFeed(AuthenticationContext.notAuthenticated())).toEqual(
        [...replyIds].reverse()
      );
    });
  }
);
