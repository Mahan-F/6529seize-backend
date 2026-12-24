import { GRADIENT_CONTRACT, MEMES_CONTRACT } from '@/constants';
import { fetchAllConsolidatedTdh, fetchAllNFTs, persistNFTs } from '@/db';
import { NFT } from '@/entities/INFT';
import { ConsolidatedTDH } from '@/entities/ITDH';
import { fetchNextgenTokens } from '@/nextgen/nextgen.db';
import { findNftTDH } from './nft_tdh';

jest.mock('@/db', () => ({
  fetchAllConsolidatedTdh: jest.fn(),
  fetchAllNFTs: jest.fn(),
  persistNFTs: jest.fn(),
  persistNextGenTokenTDH: jest.fn()
}));

jest.mock('@/nextgen/nextgen.db', () => ({
  fetchNextgenTokens: jest.fn()
}));

type TokenTdh = { id: number; tdh: number };

function givenHeldTokens(memes: TokenTdh[], gradients: TokenTdh[]) {
  const withRawTdh = (token: TokenTdh) => ({ ...token, tdh__raw: token.tdh });
  jest.mocked(fetchAllConsolidatedTdh).mockResolvedValue([
    {
      boost: 1,
      memes: memes.map(withRawTdh),
      gradients: gradients.map(withRawTdh),
      nextgen: []
    } as unknown as ConsolidatedTDH
  ]);
  jest
    .mocked(fetchAllNFTs)
    .mockResolvedValue([
      ...memes.map(({ id }) => ({ id, contract: MEMES_CONTRACT }) as NFT),
      ...gradients.map(({ id }) => ({ id, contract: GRADIENT_CONTRACT }) as NFT)
    ]);
  jest.mocked(fetchNextgenTokens).mockResolvedValue([]);
}

function persistedRanks(contract: string): Record<number, number> {
  const [nfts] = jest.mocked(persistNFTs).mock.calls[0];
  return Object.fromEntries(
    nfts.filter((n) => n.contract === contract).map((n) => [n.id, n.tdh_rank])
  );
}

describe('findNftTDH', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('ranks Memes and Gradients separately', async () => {
    givenHeldTokens(
      [
        { id: 1, tdh: 9000 },
        { id: 2, tdh: 8000 },
        { id: 3, tdh: 10 }
      ],
      [
        { id: 1, tdh: 400 },
        { id: 2, tdh: 500 }
      ]
    );

    await findNftTDH();

    expect(persistedRanks(MEMES_CONTRACT)).toEqual({ 1: 1, 2: 2, 3: 3 });
    expect(persistedRanks(GRADIENT_CONTRACT)).toEqual({ 1: 2, 2: 1 });
  });

  it('breaks TDH ties by token ID', async () => {
    givenHeldTokens(
      [
        { id: 2, tdh: 100 },
        { id: 1, tdh: 100 }
      ],
      []
    );

    await findNftTDH();

    expect(persistedRanks(MEMES_CONTRACT)).toEqual({ 1: 1, 2: 2 });
  });
});
