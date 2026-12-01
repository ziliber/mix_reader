/**
 * 基于 react-resizable-panels@4 Workspace 的任意分屏阅读。
 *
 * 能力：
 * - 任意递归分屏：SplitNode 可嵌套，每个 Tabset 是一个阅读屏，可任意叠加
 * - 调整大小：split 的 separator 原生可拖
 * - 拖拽重排：tab 头可拖拽 docking 到任意位置（原生 drop 指示器）
 * - 右键：tab 头 / 空屏右键 → 在左/右/上/下插入新屏、关闭此屏
 * - 持久化：模型保存 localStorage，刷新恢复
 */
import * as React from 'react'
import {
  Workspace,
  useParentTabset,
  type TabDropRegion,
  type TabNode,
  type TabRenderProps,
  type WorkspaceImperativeHandle,
  type WorkspaceModel,
} from 'react-resizable-panels'

import { useContextMenu, type ContextMenuItem } from '@/components/ui/context-menu'
import { useFile } from '@/features/library/queries'
import { FilePickerDialog } from '@/features/split/FilePickerDialog'
import { ReaderTabView } from '@/features/split/ReaderTabView'
import {
  loadModel,
  makeEmptyModel,
  makeTabId,
  SPLIT_STORAGE_KEY,
  type ReaderData,
} from '@/features/split/model'
import { cn } from '@/lib/utils'

export const SPLIT_KEY = SPLIT_STORAGE_KEY

const REGION_LABEL: Record<string, string> = {
  left: '左侧插入屏',
  right: '右侧插入屏',
  top: '上方插入屏',
  bottom: '下方插入屏',
}
const EDGES: TabDropRegion[] = ['left', 'right', 'top', 'bottom']

function makeTab(fileId?: string): TabNode<ReaderData> {
  return {
    id: fileId ? makeTabId({ fileId }) : `tab-${Math.random().toString(36).slice(2, 10)}`,
    title: fileId ?? '',
    data: { fileId: fileId ?? '' },
  }
}

interface Props {
  onDirtyChange?: (dirty: boolean) => void
}

/** 每个 tab 的标题（支持拖拽 + 右键菜单 + 关闭）。 */
function TabTitle({ tab, ...rest }: { tab: TabNode<ReaderData> } & TabRenderProps) {
  const tabset = useParentTabset<ReaderData>()
  const { open } = useContextMenu()
  const [picker, setPicker] = React.useState(false)
  const [region, setRegion] = React.useState<TabDropRegion | 'center'>('center')
  const d = tab.data as ReaderData
  const { data: file } = useFile(d?.fileId || '')
  const label = file?.name || (d?.fileId ? shortId(d.fileId) : '未命名屏')

  const addIn = (r: TabDropRegion) => {
    setRegion(r)
    setPicker(true)
  }

  const onPick = (fileId: string) => {
    tabset?.addTab(makeTab(fileId), { region, select: true })
  }

  const menu = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const items: ContextMenuItem[] = [
      ...EDGES.map((r) => ({ label: REGION_LABEL[r], onSelect: () => addIn(r) })),
      { label: '', separator: true },
      { label: '关闭此屏', onSelect: () => tabset?.close() },
    ]
    open(e, items)
  }

  return (
    <>
      <div
        {...rest}
        className={cn('group flex items-center gap-1 whitespace-nowrap px-2 text-xs', rest.className)}
        onContextMenu={menu}
        title="拖拽移动 · 中键关闭 · 右键菜单"
      >
        <span className="max-w-24 truncate">{label}</span>
      </div>
      <FilePickerDialog open={picker} onClose={() => setPicker(false)} onPick={onPick} />
    </>
  )
}

function shortId(v: string): string {
  return String(v).slice(0, 8)
}

/** 单个 tab 的内容（阅读器或空占位）。 */
function TabContent({ tab }: { tab: TabNode<ReaderData> }) {
  const tabset = useParentTabset<ReaderData>()
  const { open } = useContextMenu()
  const [picker, setPicker] = React.useState(false)
  const [region, setRegion] = React.useState<TabDropRegion | 'center'>('center')
  const d = tab.data as ReaderData

  const addIn = (r: TabDropRegion) => {
    setRegion(r)
    setPicker(true)
  }
  const onPick = (fileId: string) => {
    tabset?.addTab(makeTab(fileId), { region, select: true })
  }
  const menu = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const items: ContextMenuItem[] = [
      ...EDGES.map((r) => ({ label: REGION_LABEL[r], onSelect: () => addIn(r) })),
      { label: '', separator: true },
      { label: '选择文件…', onSelect: () => { setRegion('center'); setPicker(true) } },
      { label: '关闭此屏', onSelect: () => tabset?.close() },
    ]
    open(e, items)
  }

  if (!d?.fileId) {
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-2 text-xs text-muted-foreground"
        onContextMenu={menu}
      >
        <button
          type="button"
          className="rounded-md border border-dashed px-4 py-2 text-sm hover:border-primary hover:text-primary"
          onClick={() => addIn('center')}
        >
          选择文件…
        </button>
        <span>右键可在左/右/上/下插入更多分屏</span>
        <FilePickerDialog open={picker} onClose={() => setPicker(false)} onPick={onPick} />
      </div>
    )
  }
  return (
    <div className="h-full min-h-0" onContextMenu={menu}>
      <ReaderTabView fileId={d.fileId} />
    </div>
  )
}

function EmptyTabset() {
  const tabset = useParentTabset<ReaderData>()
  const { open } = useContextMenu()
  const [picker, setPicker] = React.useState(false)
  const [region, setRegion] = React.useState<TabDropRegion | 'center'>('center')
  const addIn = (r: TabDropRegion) => { setRegion(r); setPicker(true) }
  const onPick = (fileId: string) => tabset?.addTab(makeTab(fileId), { region, select: true })
  const menu = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const items: ContextMenuItem[] = [
      ...EDGES.map((r) => ({ label: REGION_LABEL[r], onSelect: () => addIn(r) })),
      { label: '', separator: true },
      { label: '选择文件…', onSelect: () => { setRegion('center'); setPicker(true) } },
    ]
    open(e, items)
  }
  return (
    <div
      className="flex h-full flex-col items-center justify-center gap-2 text-xs text-muted-foreground"
      onContextMenu={menu}
    >
      <button
        type="button"
        className="rounded-md border border-dashed px-4 py-2 text-sm hover:border-primary hover:text-primary"
        onClick={() => { setRegion('center'); setPicker(true) }}
      >
        选择文件…
      </button>
      <span>右键可在左/右/上/下插入分屏</span>
      <FilePickerDialog open={picker} onClose={() => setPicker(false)} onPick={onPick} />
    </div>
  )
}

export function SplitWorkspace({ onDirtyChange }: Props) {
  const wsRef = React.useRef<WorkspaceImperativeHandle<ReaderData, never> | null>(null)
  const [initialModel] = React.useState<WorkspaceModel<ReaderData, never>>(() => {
    const saved = loadModel(localStorage.getItem(SPLIT_STORAGE_KEY))
    if (saved && saved.root) return saved
    return makeEmptyModel()
  })

  const onModelChanged = React.useCallback(
    (model: WorkspaceModel<ReaderData, never>) => {
      try {
        localStorage.setItem(SPLIT_STORAGE_KEY, JSON.stringify(model))
      } catch {
        /* ignore */
      }
      onDirtyChange?.(true)
    },
    [onDirtyChange],
  )

  return (
    <div className="h-full min-h-0">
      <Workspace
        workspaceRef={wsRef}
        defaultModel={initialModel}
        onModelChanged={onModelChanged}
        renderTab={(tab, props) => <TabTitle tab={tab} {...props} />}
        renderEmptyTabset={() => <EmptyTabset />}
        renderTabContent={(tab) => <TabContent tab={tab} />}
      />
    </div>
  )
}