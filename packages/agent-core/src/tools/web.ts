/** 一条检索结果 */
export interface WebSearchHit {
  title: string
  url: string
  snippet: string
}

/**
 * 宿主注入的检索能力。
 * 不做内置检索源：用哪家服务、配额怎么算都由用户决定，这里只负责调用与清洗。
 */
export interface WebSearchRunner {
  search(query: string, limit: number): Promise<WebSearchHit[]>
}

/** 联网工具的名字，宿主用它决定是否注册、上下文里也按它单独统计 */
export const WEB_TOOL_NAMES = ['web_search', 'web_fetch'] as const
