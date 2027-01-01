export type GameMode = 'fc-mobile' | 'fc-27';

export type PositionGroup = 'GK' | 'DEF' | 'MID' | 'ATT';

export type FormationKey = '4-3-3' | '4-4-2' | '4-2-3-1' | '3-5-2';

export type CardRarity = 'gold' | 'promo' | 'winter' | 'toty' | 'ucl' | 'hero' | 'icon';

export type DealRating =
  | 'STEAL'
  | 'GREAT'
  | 'FAIR'
  | 'OVERPAY'
  | 'MASSIVE_OVERPAY';

export type ChaosEventType =
  | 'transferBan'
  | 'budgetCut'
  | 'budgetHike'
  | 'taxAudit'
  | 'doubleValue'
  | 'flashBlitz';

export interface PlayerStats {
  pac: number;
  sho: number;
  pas: number;
  dri: number;
  def: number;
  phy: number;
}

export interface PlayerCard {
  id: string;
  name: string;
  position: string;
  posGroup: PositionGroup;
  ovr: number;
  nation: string;
  nationCode?: string;
  club: string;
  program: string;
  rarity: CardRarity;
  baseValue: number;
  imageUrl?: string;
  shieldUrl?: string;
  clubBadgeUrl?: string;
  nationFlagUrl?: string;
  stats: PlayerStats;
}

export interface RedactedPlayerCard {
  id: string;
  posGroup: PositionGroup;
  position: string;
  rarity: CardRarity;
  isMystery: true;
}

export interface PoolDataset {
  id: string;
  mode: GameMode;
  name: string;
  shortName: string;
  description: string;
  badge: string;
  defaultBudget: number;
  defaultReserve: number;
  defaultIncrement: number;
  ovrRange: string;
  updatedAt: string;
  players: PlayerCard[];
}

export interface PoolSummary {
  id: string;
  mode: GameMode;
  name: string;
  shortName: string;
  description: string;
  badge: string;
  defaultBudget: number;
  defaultReserve: number;
  defaultIncrement: number;
  ovrRange: string;
  playerCount: number;
  counts: Record<PositionGroup, number>;
}

export interface PublicModeMeta {
  mode: GameMode;
  season: string;
}

export interface PoolFileJson {
  meta: {
    mode: GameMode;
    season: string;
    updatedAt: string;
    resetSchedule?: string;
    sourceNote: string;
  };
  pools: PoolDataset[];
}

export interface ChaosEventConfig {
  enabled: boolean;
  frequency: 'low' | 'medium' | 'high';
  types: Record<ChaosEventType, boolean>;
}

export interface RoomConfig {
  mode: GameMode;
  poolId: string;
  poolName: string;
  formation: FormationKey;
  startingBudget: number;
  bidTimerSec: number;
  bidIncrement: number;
  minReservePerSlot: number;
  totalLots: number;
  mysteryEnabled: boolean;
  mysteryChance: number;
  stealTokens: number;
  priceDropEnabled: boolean;
  priceDropPercent: number;
  botCount: number;
  chaos: ChaosEventConfig;
  proBrandName?: string;
  hideWatermark?: boolean;
}

export interface AcquiredPlayer {
  slotIndex: number;
  slotLabel: string;
  card: PlayerCard;
  paid: number;
  deal: DealRating;
  stolen: boolean;
  isDoubleValue?: boolean;
  lotNumber: number;
}

export interface ManagerState {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  isBot: boolean;
  ready: boolean;
  connected: boolean;
  budget: number;
  startingBudget: number;
  stealTokens: number;
  transferBanLots: number;
  squad: AcquiredPlayer[];
  totalSpent: number;
  passedLotNumber: number | null;
}

export interface ActiveLot {
  lotNumber: number;
  card: PlayerCard | RedactedPlayerCard;
  revealedCard?: PlayerCard;
  openingBid: number;
  currentBid: number;
  highestBidderId: string | null;
  highestBidderName: string | null;
  isMystery: boolean;
  isDiscounted: boolean;
  isDoubleValue: boolean;
  revealed: boolean;
  stealPrice: number | null;
  stolenById: string | null;
  stolenByName: string | null;
  originalWinnerId: string | null;
  originalWinnerName: string | null;
  statusText: string;
}

export interface ActiveChaosEvent {
  type: ChaosEventType;
  title: string;
  description: string;
  targetManagerId: string | null;
  targetManagerName: string | null;
  amount: number | null;
  endsAt: number;
}

export interface BidFeedEntry {
  id: string;
  ts: number;
  kind: 'bid' | 'sold' | 'unsold' | 'steal' | 'event' | 'system' | 'chat';
  actor?: string;
  text: string;
  amount?: number;
}

export interface SimMatch {
  round: string;
  homeId: string;
  homeName: string;
  awayId: string;
  awayName: string;
  homeGoals: number;
  awayGoals: number;
  winnerId: string;
}

export interface ManagerSummary {
  managerId: string;
  name: string;
  color: string;
  isBot: boolean;
  squadCount: number;
  avgOvr: number;
  totalValue: number;
  totalSpent: number;
  budgetLeft: number;
  valueEfficiency: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
}

export interface AwardEntry {
  managerId: string;
  managerName: string;
  playerName: string;
  position: string;
  ovr: number;
  paid: number;
  baseValue: number;
  diff: number;
}

export interface AuctionSummary {
  championId: string;
  championName: string;
  standings: ManagerSummary[];
  matches: SimMatch[];
  bestBargain: AwardEntry | null;
  biggestOverpay: AwardEntry | null;
  completedAt: number;
}

export type RoomPhase =
  | 'lobby'
  | 'event'
  | 'bidding'
  | 'steal'
  | 'reveal'
  | 'paused'
  | 'finished';

export interface PublicRoomState {
  code: string;
  phase: RoomPhase;
  previousPhase: RoomPhase | null;
  createdAt: number;
  updatedAt: number;
  serverTime: number;
  config: RoomConfig;
  managers: ManagerState[];
  spectatorCount: number;
  lotIndex: number;
  totalDeck: number;
  unsoldRequeued: number;
  inAcceleratedRound?: boolean;
  unsoldPoolCount?: number;
  activeLot: ActiveLot | null;
  activeEvent: ActiveChaosEvent | null;
  phaseEndsAt: number | null;
  remainingMsWhenPaused: number | null;
  feed: BidFeedEntry[];
  summary: AuctionSummary | null;
  customPoolCount: number;
  lastError?: string | null;
}

export interface ClientCreateRoomPayload {
  hostName: string;
  config: Partial<RoomConfig>;
  customPlayers?: PlayerCard[];
}

export type ClientWsMessage =
  | { type: 'join'; name: string; token?: string; managerId?: string; spectate?: boolean }
  | { type: 'ready'; ready: boolean }
  | { type: 'updateConfig'; patch: Partial<RoomConfig> }
  | { type: 'startAuction' }
  | { type: 'bid'; amount: number }
  | { type: 'pass' }
  | { type: 'steal' }
  | { type: 'skipLot' }
  | { type: 'finishEarly' }
  | { type: 'pauseToggle' }
  | { type: 'restart' }
  | { type: 'chat'; text: string }
  | { type: 'swapSlots'; fromSlot: number; toSlot: number };

export type ServerWsMessage =
  | { type: 'welcome'; managerId: string | null; token: string | null; isSpectator: boolean; state: PublicRoomState }
  | { type: 'state'; state: PublicRoomState }
  | { type: 'error'; message: string };
