export type EditionValue = string

/** 一次签发（印次）在值班侧的引用。私有目录只记路径，不进公开交付。 */
export interface EditionRef {
  edition: string
  releaseDirectory: string
}

export type TicketStatus = '待领取' | '处理中' | '待复核' | '已确认' | '已交班' | '已撤销'

/** 领取凭据：值班员从故障单领到的处理资格，交班/撤权后失效。 */
export interface Claim {
  id: string
  ticketId: string
  holder: string
  role: '原岗位' | '接班岗位'
  /** 领取时锁定的印次，交接期间不得悄悄换成别的印次。 */
  edition: string
  releaseDirectory: string
  createdAt: string
  /** active=仍可办理；confirmed=已交回认定；revoked=交班撤销 */
  state: 'active' | 'confirmed' | 'revoked'
  revokedBy?: string
  confirmedAt?: string
}

/** 一条报错定位。只有同一印次私有调试资料可核对时才允许 verified。 */
export interface LocationEntry {
  id: string
  ticketId: string
  claimId: string
  claimHolder: string
  /** 提交定位时用的印次，必须与故障单锁定印次一致 */
  edition: string
  releaseDirectory: string
  script: string
  line: number
  column: number
  /** 定位返回的源码位置；未核实时为空 */
  source?: string
  sourceLine?: number
  sourceColumn?: number
  scriptSha256?: string
  /** 本轮的核对批次，同一次交接提交的位置复核属于同一轮 */
  round: string
  status: '已核实' | '待补'
  /** 已核实的记录在映射暂时不可用时仍可查 */
  reason?: string
  createdAt: string
}

/** 交班/接班记录：一个故障单同一时间只有一条有效交班。 */
export interface HandoverRecord {
  id: string
  ticketId: string
  fromClaimId: string
  fromHolder: string
  /** 交班时仍未确认的领取，一并带进接班记录 */
  heldClaimIds: string[]
  /** continue=原岗位继续负责；revoke=撤销未确认的领取 */
  decision?: 'continue' | 'revoke'
  decidedBy?: string
  decidedAt?: string
  /** 交班时已核实、可随记录带走的旧证据 */
  carriedEvidenceIds: string[]
  /** 交班时仍待补的位置 */
  pendingLocationIds: string[]
  note: string
  createdAt: string
}

export interface Ticket {
  id: string
  title: string
  edition: string
  releaseDirectory: string
  status: TicketStatus
  createdAt: string
  claims: Claim[]
  locations: LocationEntry[]
  /** 该故障单的交接记录，按时间追加 */
  handovers: HandoverRecord[]
  /** 每次成功认定只记一条，重复提交不会追加第二份 */
  decisions: TicketDecision[]
}

export interface TicketDecision {
  id: string
  ticketId: string
  locationId: string
  claimId: string
  holder: string
  edition: string
  source: string
  line: number
  column: number
  round: string
  createdAt: string
}

export interface TicketState {
  tickets: Ticket[]
}

export type ActionResult<T = unknown> = { ok: true; data: T; message: string } | { ok: false; message: string }
