/**
 * 分屏布局数据模型。
 *
 * 基于 react-resizable-panels@4 的 Docking Workspace：模型是一棵
 * SplitNode / TabsetNode 递归树。每个「阅读屏」是一个 Tabset（内含 tab），
 * tab 的 TabData 存放要展示的文件。
 */
import type { TabNode, WorkspaceModel } from 'react-resizable-panels'

/** 单个阅读屏展示的文件。 */
export interface ReaderData {
  fileId: string
  copyId?: string
  /** 分屏内的轻量状态（预留） */
  p?: number
}

export const SPLIT_STORAGE_KEY = 'mix-reader.split-workspace'

export function makeTabId(data: ReaderData): string {
  return `tab-${data.copyId ?? data.fileId}`
}

/** 空 workspace（无任何屏）。 */
export function makeEmptyModel(): WorkspaceModel<ReaderData, never> {
  return {
    version: 1,
    floating: [],
    root: {
      type: 'tabset',
      id: 'tabset-root',
      tabs: [],
    },
  }
}

/** 单文件模型：一个 tabset 含一个 tab。 */
export function makeSingleFileModel(data: ReaderData): WorkspaceModel<ReaderData, never> {
  const tab: TabNode<ReaderData> = {
    id: makeTabId(data),
    title: data.fileId,
    data,
  }
  return {
    version: 1,
    floating: [],
    root: {
      type: 'tabset',
      id: 'tabset-root',
      tabs: [tab],
      selectedId: tab.id,
    },
  }
}

export function loadModel(raw: string | null): WorkspaceModel<ReaderData, never> | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as WorkspaceModel<ReaderData, never>
  } catch {
    return null
  }
}