/** platform PIS hardware: Line 2 landscape, upright column, banner above the doors */
export type PisStyle = 'landscape' | 'column' | 'banner';

/** Per-line presentation data; no simulation rules belong here. */
export interface LineUiData {
  /** Renderers describe the screen hardware, independently of operating mode. */
  dmiStyle?: 'navyDial' | 'statusGrid' | 'tealPanel' | 'alstomBlue' | 'cascoGrey';
  pisStyle?: PisStyle;
  /** banner route map: transfer circles left / right of each station's pill, as photographed */
  pisRouteBadges?: Record<string, [string[], string[]]>;
  dmiSpeedWarning?: 'permitted' | 'target';
  /** navyDial: the highest available mode beside the B/M wheel under the dial, by the level the
   * train could run in, as on the real screen; absent = the live available mode-level */
  dmiModeLabel?: Partial<Record<'CBTC' | 'TBTC', string>>;
  /** DMI log wording seen on this line's real screen; an absent entry logs nothing. */
  /** log text when the EB applies: by EB cause (model EbCause), else emergencyBrake for any cause */
  dmiAlarms?: { speedWarning?: string; emergencyBrake?: string; ebCause?: Partial<Record<string, string>> };
  tripNumber?: { prefix: string; source: 'duty'; digits: number };
  faultProcedures?: Record<string, string>;
  environmentTitle?: string;
  documentTitle: string;
  bootTitle: string;
  desktopTitle: string;
  headerTitle: string;
  headerSubtitle: string;
  lineNameEn: string;
  pisColorCss: string;
  preferencePrefix: string;
  helpIntro: string;
  helpDmi: string;
  helpScenarios: string;
  helpEnvironment: string;
  holidayNotice: { eve: string; day: string; returning: string; suffix: string };
  stationNameLines: Record<string, [string, string]>;
  transferColors: Record<string, number>;
  overviewWidth: number;
  /** whole-line overview packed to fill the view on this many rows, or on whichever of these
   * counts gives the largest zoom for the view's size (default: unpacked, rows by largest zoom) */
  overviewRows?: number | readonly number[];
}
