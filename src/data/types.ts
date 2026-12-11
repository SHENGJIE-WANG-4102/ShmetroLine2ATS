import type { SimulationData } from './simulation';
import type { LineUiData, PisStyle } from './ui';
import type { DayType, TrackDir } from '../sim/model';

/** Operational admission of a physical turnback (D285). The topology data owns the
 * tracks, switches and routes; this overlay only records what operations allow on
 * them, so a second data source of the same wires is avoided. */
export interface TurnbackPolicy {
    /** station id */
    station: string;
    /** arriving direction this policy speaks for */
    fromDir: TrackDir;
    /** a normal passenger turn; false = temporary or emergency use only */
    normalUse: boolean;
    /** where passengers are handled during the turn */
    passengerPolicy?: 'board' | 'alight-only' | 'none';
    /** cars that may stand at this station's turnback at once; a queue waiting on the
     * platform counts against the same places */
    standCapacity?: number;
    /** longest stand from arrival to departure admitted here (s) */
    maxStandS?: number;
    evidence: 'A' | 'B' | 'C';
}
/** Minimal operational route catalogue (D285). The physical routes stay in the
 * topology; this records which of them operations admit, with the evidence grade
 * (A: official, B: field/layout-derived, C: hypothesis). Emergency candidates are
 * declared but not filled this round. */
export interface RouteCatalogEntry {
    station: string;
    fromDir: TrackDir;
    toDir: TrackDir;
    use: 'normal' | 'temporary' | 'emergency';
    evidence: 'A' | 'B' | 'C';
}
export interface RouteCatalog { entries: readonly RouteCatalogEntry[] }

/** Shared schemas. Values and per-line evidence live under data/lines/. */
export interface SourceRef {
    id: string;
    title: string;
    url: string;
    used: string;
}
/** Where one main of a joining run meets the same-direction main of the run it joins. */
export interface JoinTrack {
    /** the turnout on that main, from the join station's centre (m, DN-ward positive) */
    at: number;
    /** this track has a platform face of its own at the join station before it meets the main */
    platform?: boolean;
}
export interface StationData {
    opened?: boolean;
    pisLayout?: 'classic' | 'wide';
    /** this station's PIS hardware when it differs from the line's `ui.pisStyle` */
    pisStyle?: PisStyle;
    id: string;
    name: string;
    dmiName?: string;
    formerName?: string;
    /** distance from the previous station in the list (m); null where a run of stations starts */
    interM: number | null;
    /** A branch: the station list holds one run of stations after another, each listed DN-ward
     * (a branch before the run it joins, so that the list as a whole still runs DN). The last
     * station of a branch names the station it runs into, and the distance to it. */
    joins?: { station: string; interM: number } & Record<'DN' | 'UP', JoinTrack>;
    transfers: string[];
    dwell: number;
    demand: number;
    sidePlatform?: ('DN' | 'UP')[];
    /** mains whose train has a platform on both sides (the usual face and one opposite it):
     * door enable, ATO and the driver open both sides there */
    doubleSided?: ('DN' | 'UP')[];
}
export type CrossoverKind = '/' | '\\';
export interface CrossoverDef {
    station: number;
    offset: number;
    /** '/' or '\' single crossover; 'X' a scissors (both diagonals on one centre, crossing) */
    kind: CrossoverKind | 'X';
}
export interface LeadDef {
    depot: string;
    flow?: 'in' | 'out';
    /** A yard with two leads where each direction enters by its own lead (港城路停车场): the portal
     * of this direction takes this lead, so entries both ways need not queue on one throat. */
    entryDir?: 'DN' | 'UP';
    /** With the depot's DepotDef.shunts: the 牵出线 (0 nearer the main) whose yard track this lead's
     * moves come from or go to (default: the lead's order among the depot's leads). */
    yardLine?: 0 | 1;
}
/** Two parallel 牵出线 off a yard's throat, out to buffers (嘉定北 城北路停车场). The depot's leads
 * end on line 0 (the one nearer the main), joining it towards the buffers; a move in or out runs to
 * a 牵出线's end, changes ends there and runs back into the yard or down a lead. Offsets are from
 * the depot station's centre. */
export interface ShuntGroupDef {
    /** where the lines' yard tracks start (the yard lies on the far side of it from the buffers) */
    yard: number;
    /** the buffers */
    end: number;
    /** drawing lanes of line 0 and line 1 */
    lanes: [SidingLane, SidingLane];
    /** crossovers between the lines: 'X' a scissors; a single one names the line whose turnout lies nearer the yard */
    crossovers: ({ at: number; kind: 'X' } | { at: number; kind: 'single'; nearYard: 0 | 1 })[];
}
export interface SidingDef {
    purpose?: 'interline';
    id: string;
    name: string;
    station: number;
    side: 'west' | 'east';
    at: number;
    length: number;
    connect?: 'both' | 'UP' | 'DN';
    lane?: SidingLane;
    turnback?: boolean;
    lead?: LeadDef;
    link?: {
        main: 'UP' | 'DN';
        at: number;
    };
}
/** farUP / farDN, deepUP / deepDN: further lanes outside outUP / outDN, for tracks side by side out there */
export type SidingLane = 'mid' | 'midUP' | 'midDN' | 'outUP' | 'outDN' | 'farUP' | 'farDN' | 'deepUP' | 'deepDN';
export interface PairStubDef {
    link?: { main: 'UP' | 'DN'; at: number };
    id: string;
    name: string;
    length: number;
    /** Ordinary single-train head distance from the stub entry joint, beyond its outer throat.
     * The original deep stop and usable track length remain available. */
    turnbackDistance?: number;
    turnback?: boolean;
    lead?: LeadDef;
}
export interface PairDef {
    id: string;
    station: number;
    side: 'west' | 'east';
    at: number;
    stubs: [
        PairStubDef,
        PairStubDef
    ];
}
export interface LoopDef {
    id: string;
    name: string;
    station: number;
    west: number;
    east: number;
    platform?: boolean;
    /** With `platform`: the main whose island the middle-track face shares (default UP, 广兰路);
     * 'both' when an island lies on each side of the middle track (三林). Its waiting passengers
     * are those of that main's face (UP for 'both'). */
    island?: 'UP' | 'DN' | 'both';
    /** Permit a protected pull-out and reversal for entry from either main platform. */
    localEntryShunt?: boolean;
    /** A platformless loop where trains may also change ends: a train arriving either way enters
     * it heading its own way, changes ends and leaves on the other main (D203). */
    turnback?: boolean;
}
export interface TailDef {
    station: number;
    side: 'west' | 'east';
    length: number;
    /** Optional fixed buffer distance from station centre, independent of throat geometry. */
    bufferFromStation?: number;
    scissors?: boolean;
    turnback?: boolean;
    /** Extra distance from the platform to the first crossover, and distance between crossover centres
     * (0: a true scissors, the diagonals cross on one centre). */
    scissorsApproach?: number;
    scissorsSpacing?: number;
    scissorsHalfSpan?: number;
    /** Head position beyond the track's outer throat, independent of its buffer. */
    turnbackDistance?: number;
}
export interface DepotDef {
    id: string;
    name: string;
    short: string;
    station: number;
    stablingTracks: number;
    work: {
        daily: boolean;
        monthly: boolean;
        overhaul: boolean;
    };
    capacity: number;
    exitTime: number;
    source: string;
    shunts?: ShuntGroupDef;
}
export interface FixedRun {
    from: string;
    to: string;
    departures: number[];
    board: string[];
    alight: string[];
    depotFrom: string;
    depotTo: string;
    /** Day types the run is published on. Absent: every day type (a weekday late train does not
     * run on a weekend whose core service ends later). */
    days?: DayType[];
}

export interface CoreLineData {
  SOURCES: SourceRef[];
  STATIONS: StationData[];
  STATION_EN: Record<string, string>;
  LINE_INFO: {
    cars?: number;
    name: string;
    shortName: string;
    color: number;
    colorCss: string;
    trainLength: number;
    platformLength: number;
    maxSpeedKmh: number;
    capacity: number;
    crushCapacity: number;
    fleet: number;
};
  FLEET_TYPES: {
    type: string;
    from: number;
    to: number;
    digits: 4 | 5;
    source: string;
}[];
  FLEET: {
    no: string;
    type: string;
    n: number;
}[];
  DIRECTIONS: {
    readonly DN: {
        readonly label: string;
        readonly towards: string;
        readonly prefix: string;
    };
    readonly UP: {
        readonly label: string;
        readonly towards: string;
        readonly prefix: string;
    };
};
  LAYOUT: {
    tails: TailDef[];
    pairs: PairDef[];
    sidings: SidingDef[];
    loops: LoopDef[];
    crossovers: CrossoverDef[];
    depots: DepotDef[];
    zones: {
        id: string;
        name: string;
        fromStation: number;
        toStation: number;
        /** The overview of this area also shows this one station of the next area (drawn right after its own last station); ownership stays with the next area. */
        viewStation?: number;
    }[];
    maxSectionLength: number;
};
  SPEED_LIMITS: {
    from: number;
    to: number;
    kmh: number;
    reason: string;
}[];
  TURNOUT_SPEEDS: {
    crossover: number;
    siding: number;
    depot: number;
    tail: number;
};
  OPERATIONS: {
    /** Per approach, independent of weather; zero preserves the existing adhesion model. */
    atoRandomOverrunProbability: number;
    /** ATO 自动对标的停车误差：在 ±maxM 内随机，overshootShare 为过标比例（缺省为不加误差） */
    atoStopAccuracy?: { maxM: number; overshootShare: number };
    uto?: {
      crewLabel: string; doorWarningS: number; turnbackS: number;
      wakeLeadS: number; powerS: number; pantographS: number; selfTestS: number;
      clearS: number; washEvery: number; washS: number;
      takeoverStepS: number[]; randomTakeoversPerDay: number; randomTakeoverFromS: number; randomTakeoverSpacingS: number; manualDurationS: number;
      resetS: number; resetSuccess: number;
    };

    maintenance: {
        dailyLimit: number;
        monthlyPeriod: number;
        monthlyLimit: number;
        monthlyDays: number;
        overhaulDays: number;
        overhaulCount: number;
        /** Minimum ongoing workshop occupancy; absent keeps the existing due-only policy. */
        minimumWorkshopStock?: number;
    };
    intervalTrainLimits: {
        from: string;
        to: string;
        limit: number;
    }[];
    randomFaults: {
        levels: {
            count: number;
            majorProbability: number;
        }[];
        crowdWindows: number[][];
        kinds: {
            kind: string;
            weight: number;
            scope: "passenger" | "peak" | "all";
            vehicle?: boolean;
            minLevel: number;
        }[];
        majorKinds: string[];
    };
    firstWestTerminusDep: number;
    firstEastTerminusDep: number;
    lastBigEastboundDep: number;
    lastLateEastboundDep: number;
    lastBigWestboundDep: number;
    lastBigWestboundArrival: number;
    peakCoreHeadway: number;
    minTurnback: Record<string, number>;
    /** Seconds a turned train may stand at its departure platform before an origin departure
     * as normal work (doors open, boarding); a longer wait is a long wait. Absent: 0. */
    originStandS?: number;
    /** Shared physical rear-turnback legs and cab work; absent retains the existing timing. */
    rearTurnback?: { entryRunS: number; changeEndsS: number; exitRunS: number };
    /** Station IDs where long turnback waits remain at the platform. */
    longWaitPlatformStations?: readonly string[];
    /** Operational admission overlay on the physical turnbacks (D285); absent keeps
     * the existing platform and capacity rules. */
    turnbackPolicies?: readonly TurnbackPolicy[];
    /** Minimal operational route catalogue (D285); physical routes stay in the topology. */
    routeCatalog?: RouteCatalog;
    platformTurnClear: Record<string, number>;
    /** Minimum dwell when a revenue trip ends and its passengers are cleared (清客), planning and runtime alike; absent = passenger exchange only. */
    terminalClearS?: number;
    /** Change of ends on a platform turnback track (s), by station ID; absent = 40. */
    platformChangeEndsS?: Record<string, number>;
    /** Depot moves run the way the leads face: a portal that changes ends on its junction platform is
     * never used, and a car taken out of a depot turns only at a line end (never at an intermediate
     * station, never beyond its first stop and back). Absent: reverse portals are used as built. */
    naturalDepotMoves?: boolean;
    /** A depot's exits and returns do not run at the same time (边出边回): the windows of the two kinds on one
     * depot keep at least this apart (s). Absent: they may overlap as the leads allow. */
    depotMoveGapS?: number;
    /** A move taking a car home boards passengers only where a train is wanted (none called there within the published
     * average interval before it, a range's midpoint; a peak's outer alternation needs one more); elsewhere it runs among
     * the service trains without boarding anybody. Absent: it boards wherever a station is open. */
    positioningBoardsWhereWanted?: boolean;
    /** Depot keys whose cars, taken out to turn at a line end and run the other way, only position there: the move
     * out boards only where a train is wanted, as a move home does (the other depots' exits are the service itself). */
    positioningExits?: readonly string[];
    /** No car enters a depot before this clock (end of the morning peak): cars that pulled out keep
     * working through the peak; balancing moves wait for the day or the night. */
    noDepotReturnBefore?: string;
    /** Longest a turning car may stand on an intermediate station's own middle track (s), by station id;
     * the track holds one car (the plan's place calendar), so only one car stands there at a time. */
    longStand?: Record<string, number>;
    /** Longest a car may stand at a line end between arrival and departure (s), by station id; absent,
     * the end's interval rule (D173). A terminal whose tail holds several cars through a sparse spell
     * (晚平峰虹桥火车站候发) sets it in the line's data. */
    lineEndLayover?: Record<string, number>;
    depotReturns: {
        depot: string;
        dir: "UP" | "DN";
        station: string;
        /** No revenue trip is cut at `station` after this clock: the last revenue train to that terminal is
         * earlier, and later trains run on to their normal end (2 号线：最后一班载客到淞虹路的车之后，
         * 往淞虹路的车空放回段). */
        revenueUntil?: number;
        /** Day types the `revenueUntil` cutoff applies to. Absent: every day type. */
        days?: ("weekday" | "weekend")[];
        service?: {
            terminal: string;
            intervalMultiplier: number;
            /** The terminal's arrival gap may also reach the published interval of the time, whatever the multiple gives. */
            withinOfficial?: boolean;
        };
    }[];
    overnightStabling: {
        station: string;
        count: number;
        departure: "UP" | "DN";
        kind: "terminal" | "platform" | "origin" | "feeder";
        origin?: string;
        /** Day types the place is used on. Absent: every day type. A place observed on one day
         * type (a field recording of a Tuesday night) does not change the other's plan. */
        days?: ("weekday" | "weekend")[];
        track?: string;
        nightAfter?: number;
        /** Store by a separate empty move after serving the requested terminal. */
        preserveService?: boolean;
    }[];
    hotStandby: {
        station: string;
        track: "turnback" | "storage";
        berth: number;
        depot?: string;
        incoming?: "UP" | "DN";
        /** A dispatched callout may run empty to its first boardable station. */
        emptyCalloutToFirstPlatform?: boolean;
        /** Other real yard sources, in preference order, when the default source cannot supply this standby. */
        alternatives?: { depot: string; incoming: "UP" | "DN" }[];
          /** May remain unassigned, with a reported reason, when no safe slot/source exists. */
          optional?: boolean;
        /** Own standby windows per day type; absent means the line's default windows. */
        windows?: Partial<Record<'weekday' | 'weekend', { from: number; need: number; to: number }[]>>;
        /** Late trains at this terminal take the next ready departure in arrival order (D148). */
        firstReady?: boolean;
        /** A stored spare with no yard source: the last train to arrive here in a window (from
         * `from`, before `need`) stays; from `need` it runs empty to this station and works the
         * first departure there. Several stations: the one the day's trains leave the most room at. */
        serves?: string | readonly string[];
    }[];
    /** Preferred rear turnback track by station id (berth name); others are alternatives. */
    mainTurnback?: Record<string, string>;
    platformPassKmh: number;
    platformStopKmh: number;
    autoDoorOpenDelay: readonly [number, number];
    reverseKmh: number;
    depotDoorTests: Record<string, {
        beforeSignal: number;
    }>;
    /** Mandatory operational work at a depot lead; durations are seconds.
     * Exit work uses the existing door-test position where one is configured. */
    depotLeadWork?: Record<string, {
        exitS: number;
        entryS: number;
        entryPosition: 'lead' | 'platform';
    }>;
    /** D250: depots whose returns that change ends on the junction platform the planner admits one
     * at a time, as the runtime's resource arbitration does. A line lists its depots once its plan
     * leaves room for that (line 11 not yet: its post-peak returns to 川杨河 then have no slot). */
    serialReversingEntries?: readonly string[];
    /** Scope of the existing conservative entry/exit slot check. */
    depotLeadConflictScope?: Record<string, 'path' | 'yard'>;
    sectionRunAllowanceS: number;
    sectionCruiseMinKmh: number;
    /** Fixed ATO speed-limit steps (km/h) used to spend running slack; absent: continuous. */
    atoSpeedStepsKmh?: readonly number[];
    /** Absolute coast-end floor (km/h); used when sectionCoastDropKmh is absent. */
    sectionCoastMinKmh?: number;
    /** Coast-end floor relative to the section's cruise speed (km/h below it); overrides sectionCoastMinKmh. */
    sectionCoastDropKmh?: number;
    passRunMargin: number;
    autoStartDelay: readonly [number, number];
    atoDriverWork: {
        postLockExtraS: number;
        turnbackExtraS: {
            rear: number;
            front: number;
        };
        turnbackDoorCycles: {
            rear: number;
            front: number;
        };
        legacyEndChangeS: number;
    };
};
  EXPOSED: {
    from: number;
    to: number;
    kind: 'elevated' | 'ground';
    name: string;
}[];
  PROFILE_ANCHORS: {
    elevatedFrom: number;
    groundFrom: number;
};
  WEATHER_RULES: {
    wind: {
        level: number;
        label: string;
        kmh: number;
        elevatedOnly: boolean;
    }[];
    rain: {
        label: string;
        kmh: number;
        elevatedOnly: boolean;
    };
};
  POSSESSIONS: {
    candidates: number[];
    morningUntil: number;
    nightFrom: number;
    nightTo: number;
};
}
export interface FirstLastRow {
    station: string;
    firstE: string;
    firstW: string;
    lastE: string;
    lastW: string;
    lastG: string;
    /** further westbound trains of a station that has several (往花桥 / 往安亭) */
    firstW2?: string;
    lastW2?: string;
    lastW3?: string;
}
export interface OfficialHeadway {
    name: string;
    /** the row is published for one direction only (往迪士尼 / 往郊区); unset: both */
    dir?: 'DN' | 'UP';
    from: string | null;
    to: string | null;
    /** the published average holds only up to this clock: from it the line's verified timetable already builds up
     * to the next peak inside the published period, and the rest of the period is checked as the general row */
    heldUntil?: string;
    sections: [
        string,
        string,
        number | readonly [number, number]
    ][];
}

/** A westbound first/last column of a line with several westbound destinations (Y 形：往虹桥火车站 / 往航中路).
 * The published value is the arrival at the destination station itself. */
export interface FirstLastWestColumn {
    /** row field it is read from */
    key: 'W' | 'W2' | 'W3';
    /** destination station id (the published value at it is an arrival) */
    destination: string;
    /** table header, e.g. 'last→航中路' */
    label: string;
}
export interface FirstLastData {
  FIRST_LAST: FirstLastRow[];
  HQ_LATE_RUN: FixedRun | null;
  FIXED_LATE_TRAINS: FixedRun[];
  OFFICIAL_HEADWAYS: Record<'weekday' | 'weekend', OfficialHeadway[]>;
  /** westbound columns the line publishes; unset: one column, trips ending at station 0 */
  WEST_COLUMNS?: FirstLastWestColumn[];
}
export interface OtherLastTrain {
    station: string;
    line: string;
    toward: string;
    dep: number;
    friSat?: number;
    walk: number;
}

export interface LastTrainsData {
  OTHER_LAST_TRAINS: OtherLastTrain[];
}
export type SoundKind = 'arrive' | 'depart' | 'ambience' | 'prefix' | 'station-name' | 'suffix' | 'close' | 'open' | 'close-motion' | 'door-warn-open' | 'door-warn-close' | 'door-motion-open' | 'door-motion-close' | 'interior-departure' | 'interior-special' | 'interior-prefix' | 'interior-name' | 'interior-suffix' | 'interior-arrival' | 'interior-rolling' | 'interior-idle';
export type SoundDirection = 'DN' | 'UP' | 'both' | 'shared';
export type AnnouncementDoorSide = 'L' | 'R' | 'B';
export interface SoundClip {
    id: string;
    file: string;
    kind: SoundKind;
    station: string;
    direction: SoundDirection;
    side: 'east' | 'west' | 'both' | 'shared';
    source: string;
    range: [number, number];
    both: boolean;
    confidence: 'high' | 'medium' | 'low';
    stopAt?: number;
    startAt?: number;
    anchorAfterTail?: boolean;
    fadeInS?: number;
    fadeOutS?: number;
    sourceGain?: string;
    voiceRange?: [number, number];
    otherAt?: number;
    anchorErrorS?: number;
    advanceS?: number;
    name?: string;
    loopCrossfadeS?: number;
    truncatedTail?: boolean;
    embeddedDestination?: string;
    effects?: 'cabin-floor' | 'rolling-noise' | 'door-warning' | 'door-mechanism';
    provenance?: 'original' | 'composed';
    recordedDestination?: string;
    recordedDirection?: 'DN' | 'UP';
    destination?: string;
    doorSide?: AnnouncementDoorSide;
    composition?: readonly string[];
    durationS?: number;
}

export interface SoundbankData {
  SOUNDBANK_DIRECTORY: string;
  SOURCE_GAIN_REFERENCES: readonly ({
    readonly source: string;
    readonly range: readonly [number, number];
    readonly targetLUFS: number;
})[];
  SOUND_BANK: readonly SoundClip[];
  clipDuration: (clip: SoundClip) => number;
}
export type RecordedVolume = 'small' | 'medium' | 'large';
export type VoiceLanguage = 'zh' | 'en' | 'bilingual';
export interface VoicePart {
    id: string;
    language: VoiceLanguage;
    speaker: 'onboard-zh' | 'onboard-en' | 'recorded-pair' | 'platform-zh';
    role: string;
    name?: string;
    source: SoundClip['source'];
    range: [number, number];
    confidence: SoundClip['confidence'];
    effects?: 'clean-speech-zh' | 'clean-speech-en';
    file?: string;
}
export interface OriginalAnnouncement {
    id: string;
    station: string;
    direction: 'DN' | 'UP';
    type: 'next' | 'arrived';
    source: SoundClip['source'];
    recordedDestination: string;
    range: [number, number];
    confidence: SoundClip['confidence'];
    doorSide: AnnouncementDoorSide;
    destinationSentence?: [number, number];
    destinationName?: [number, number];
    transferRange?: [number, number];
    terminalOnly?: boolean;
    directionNeutral?: boolean;
    recordedDirection?: 'DN' | 'UP';
    delayS?: number | null;
    advanceS?: number;
    measuredAdvance?: boolean;
    arrivalRecipe?: readonly string[];
}
export interface OnboardAnnouncement {
    station: string;
    direction: 'DN' | 'UP';
    source: SoundClip['source'];
    destination: string;
    doorSide: AnnouncementDoorSide;
    missingSentences: readonly string[];
    next?: {
        clipId: string;
        phraseAt: number;
        delayS: number | null;
        /** delayS was measured for this clip and replaces the line's ONBOARD_NEXT_DELAY_S */
        measuredDelay?: boolean;
        confidence: SoundClip['confidence'];
    };
    arrived?: {
        clipId: string;
        phraseAt: number;
        advanceS: number;
        measuredAdvance: boolean;
        confidence: SoundClip['confidence'];
    };
}

export interface OnboardbankData {
  VOICE_CROSSFADE_S: number;
  RECORDED_VOLUME_GAINS: {
    readonly small: number;
    readonly medium: number;
    readonly large: number;
};
  VOICE_SOURCES: readonly ({
    readonly id: string;
    readonly filename: string;
    readonly recordedDate: string;
    readonly durationS: number;
} | {
    readonly id: string;
    readonly filename: string;
    readonly durationS: number;
})[];
  FIELD_1016_VOICE_PARTS: readonly VoicePart[];
  ORIGINAL_ONBOARD: readonly OriginalAnnouncement[];
  ONBOARD_DESTINATIONS: readonly (string)[];
  ADDITIONAL_ONBOARD_ROUTES: readonly {
    from: string;
    to: string;
    direction: 'DN' | 'UP';
}[];
  FIELD_ORIGINAL_ONBOARD: readonly OriginalAnnouncement[];
  RECORDED_ONBOARD: OriginalAnnouncement[];
  VOICE_PARTS: readonly VoicePart[];
  ONBOARD_NEXT_DELAY_S: number;
  ONBOARD_ARRIVAL_ADVANCE_S: number;
  onboardDoorSide: (station: number, direction: 'DN' | 'UP', destination: string) => AnnouncementDoorSide;
  compatibleVoiceRecipe: (recipe: readonly VoicePart[], station: string) => boolean;
  FIELD_1016_TERMINAL_CLIP: SoundClip;
  ONBOARD_HOLD_CLIP: SoundClip;
  ONBOARD_HOLD_DELAY_S: number;
  ONBOARD_HOLD_REPEAT_S: number;
  ONBOARD_RENDER_BANK: readonly SoundClip[];
  ONBOARD_ANNOUNCEMENTS: readonly OnboardAnnouncement[];
  onboardAnnouncement: (station: string, direction: 'DN' | 'UP', destination: string, side: AnnouncementDoorSide, catalog?: readonly OnboardAnnouncement[]) => OnboardAnnouncement | undefined;
}

export interface DoorbankData {
  DOOR_REFERENCE_TIMING: {
    readonly openingS: number;
    readonly warningToMotionS: number;
    readonly motionToLockedS: number;
};
  /** A part a take never recorded is omitted, not given an invented window; its clip is simply absent from DOOR_BANK. */
  DOOR_TAKES: readonly ({
    readonly id: string;
    readonly station: string;
    readonly primary: true;
    readonly open?: readonly [number, number];
    readonly warn?: readonly [number, number];
    readonly close?: readonly [number, number];
    readonly lockedAt?: number;
    readonly confidence: string;
} | {
    readonly id: string;
    readonly station: string;
    readonly primary: false;
    readonly open?: readonly [number, number];
    readonly warn?: readonly [number, number];
    readonly close?: readonly [number, number];
    readonly lockedAt?: number;
    readonly confidence: string;
})[];
  DOOR_BANK: readonly SoundClip[];
  /** 'random': every eligible take plays, picked per trip, station and event; default plays the primary take only. */
  DOOR_SELECTION?: 'primary' | 'random';
}
export interface VvvfClip {
    file: string;
    table: [number, number][];
    plateau: [number, number, number];
}
export interface VvvfTake {
    id: string;
    vehicleType: string;
    /** A saloon recording, not a pick-up: its level already follows speed as heard on board, so it plays at this
     * fixed gain instead of the pick-ups' speed-fitted cabin gain (src/ui/vvvf.ts cabinVvvfGain). */
    cabinGain?: number;
    power: VvvfClip;
    brake: VvvfClip;
}

export interface VvvfData {
  VVVF_HZ_PER_MS: number;
  VVVF_TRACTION: [number, number][];
  VVVF_BRAKE: [number, number][];
  VVVF_TAKES: readonly VvvfTake[];
}
export type RideDirection = 'DN' | 'UP';
export type RecordingId = string;
export interface RecordingSource {
    id: RecordingId;
    filename: string;
    kind: 'ride' | 'platform';
    durationS: number;
    clockStart: string | null;
    clockStartNotBefore?: string;
    clockStartPrecision?: 'minute';
    recordedDate?: string;
    vehicleLabel?: string;
    observedFrom?: string;
    note?: string;
    from: string;
    to: string;
    directions: RideDirection[];
    doorReferences?: {
        direction: RideDirection;
        car: number;
        door: number;
        trainType: string;
    }[];
}
export interface AcousticCandidate {
    at: number;
    searchRadiusS: number;
    evidence: 'closing-tone-pulses' | 'rising-traction-band' | 'opening-band-step' | 'door-impact-duration' | 'traction-switch-and-rolling';
}
export type RideConfidence = 'high' | 'medium' | 'low';
export interface RideEventEvidence {
    confidence: RideConfidence;
    method: AcousticCandidate['evidence'] | 'spectral-knee' | 'user-marker' | 'file-boundary';
    gainDb?: number;
    impactAt?: number;
    travelS?: number;
    powerAt?: number;
    rollingConfirmed?: boolean;
    score?: number;
    edgeLimited?: boolean;
    preContextLimited?: boolean;
    bandHz?: [number, number];
    ridgeFallDb?: number;
    lowBeforeDb?: number;
    lowAfterDb?: number;
    lowFallDb?: number;
    floorDb?: number;
    ambiguous?: boolean;
    autoAt?: number;
    note?: string;
}
export interface RideStop {
    recording: RecordingId;
    station: string;
    direction: RideDirection;
    stop: number | null;
    open: number | null;
    close: number | null;
    closingMotion?: number | null;
    start: number | null;
    evidence: Partial<Record<'stop' | 'open' | 'close' | 'closingMotion' | 'start', RideEventEvidence>>;
    candidates: Partial<Record<'open' | 'close' | 'closingMotion' | 'start', AcousticCandidate>>;
    analysisWindowS: [number, number] | null;
    note?: string;
}
export interface RecordingDoorReview {
    recording: RecordingId;
    station: string;
    reviewedOn: string;
    clipWindowS: [number, number];
    reply: string;
    note?: string;
    openingNotHeard?: boolean;
    events?: Partial<Record<'open' | 'close' | 'closingMotion' | 'locked', {
        at: number;
        confidence: RideConfidence;
        method: 'user-marker' | 'opening-band-step';
        rangeS?: [number, number];
        presenceConfirmed?: boolean;
        timingConfirmed?: boolean;
        edgeLimited?: boolean;
        note?: string;
    }>>;
}
export type RideMeasuredEvent = 'stop' | 'open' | 'closingMotion' | 'start' | 'close';

export interface RidelogData {
  LEGACY_RECORDING_IDS: readonly (string)[];
  FIELD_1016_RECORDING_IDS: readonly (string)[];
  RECORDING_SOURCES: RecordingSource[];
  RIDE_LOG: RideStop[];
  BRAKE_STOP_MEASUREMENTS: (RideEventEvidence & {
    station: string;
    at: number;
})[];
  USER_RIDE_MARKERS: {
    station: string;
    event: 'stop' | 'close' | 'start';
    at: number;
}[];
  USER_DOOR_REVIEWS: RecordingDoorReview[];
  USER_DOOR_REFERENCES: {
    recording: RecordingId;
    station: string;
    open: number;
    closingMotion: number;
    locked: {
        raw: string;
        parsedSeconds: number;
        usable: boolean;
    };
};
  RIDE_MODEL_BASELINE: {
    revision: string;
    tripG: string;
    tripW: string;
    tripAirport: string;
    airportFullSeconds: number;
    wholeRecordedModelSeconds: number;
    terminalDN: string;
    terminalUP: string;
    intervals: {
        direction: string;
        from: string;
        to: string;
        runS: number;
        dwellS: number;
    }[];
};
  RIDE_MEASURED_EVENTS: readonly RideMeasuredEvent[];
  usableRideEvent: (row: RideStop, event: RideMeasuredEvent) => boolean;
  summarizeRideLog: (rows: readonly RideStop[]) => {
    rows: number;
    events: Record<RideMeasuredEvent, {
        high: number;
        medium: number;
        low: number;
        missing: number;
    }>;
    run: {
        count: number;
        meanS: number | null;
    };
    dwell: {
        count: number;
        meanS: number | null;
    };
    openingLag: {
        count: number;
        meanS: number | null;
    };
    warningToStart: {
        count: number;
        meanS: number | null;
    };
    closingToStart: {
        count: number;
        meanS: number | null;
    };
    paired: {
        count: number;
        runMeanS: number | null;
        dwellMeanS: number | null;
    };
};
}

export interface OnboardfieldData {
  FIELD_1021_ORIGINALS: readonly OriginalAnnouncement[];
  FIELD_1021_PARTS: readonly VoicePart[];
}

/** A catalogue without local recordings has empty banks and evidence arrays. */
export interface LineAudioData {
  soundbank: SoundbankData;
  onboardbank: OnboardbankData;
  doorbank: DoorbankData;
  vvvf: VvvfData;
  ridelog: RidelogData;
  onboardfield1021: OnboardfieldData;
}
export interface LineData {
  /** Stable public selector; local station/depot/trip ids are scoped by it. */
  id: string;
  branding: { title: string; shortName: string; color: string; badgeUrl: string; logoText: string };
  unattended: { doorClose: boolean; turnback: boolean; wakeSleep: boolean; depotMoves: boolean };
  /** The dispatcher can put the whole line on driver-driven ATO (DTO compatibility mode) as a
   * fallback from DTO, and an operating day can start in it. */
  lineAtoFallback: boolean;
  /** Trains normally run DTO (FAM on an unattended line): the train departs by itself and changes
   * ends without a driver's work. false: GoA2, the driver runs ATO (AM), changes ends and presses
   * the ATO start buttons at every departure. */
  dto: boolean;
  signalling: { primary: 'CBTC' | 'TBTC' | 'TACS' | 'fixed'; fallback: ('CBTC' | 'TBTC' | 'TACS' | 'fixed')[]; onLoss: 'fallback' | 'restrictedManual' | 'wait';
    /** Wayside signals for CBTC trains. 'darkForCbtc': a signal whose route (or, with none set, every
     * route it starts) is a running route stays dark for a communicating train in a CBTC zone; shunt
     * routes (turnback, siding, tail, depot) stay lit. 'lit': every signal is always lit. */
    wayside: 'darkForCbtc' | 'lit';
    /** A lit platform starter in front of a train standing at its stop clears only once that
     * train's TDT shows this many seconds or fewer (held: stays red). Absent: it clears with
     * its route. */
    starterClearS?: number };
  automation: 'DTO' | 'UTO' | 'ATO';
  core: CoreLineData;
  firstLast: FirstLastData;
  lastTrains: LastTrainsData;
  audio: LineAudioData;
  simulation: SimulationData;
  ui: LineUiData;
}
/** Selection is a group so shared-line worlds can be added without a new entry contract. */
export interface LineGroup {
  id: string;
  name: string;
  lines: readonly LineData[];
  lineIds: readonly string[];
  developmentOnly?: boolean;
}
export interface ScopedId {
  lineId: string;
  kind: 'station' | 'depot' | 'trip' | 'train';
  localId: string;
}
