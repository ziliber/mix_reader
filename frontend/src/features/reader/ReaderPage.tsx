import * as React from 'react'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import {
  ArrowLeft, Bookmark, BookmarkCheck, Copy, ExternalLink, FileOutput, Languages,
  Layers, MoreHorizontal, RotateCcw, RotateCw, Scissors, Sparkles,
  Star, Undo2, ZoomIn, ZoomOut,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { useContextMenu, type ContextMenuItem } from '@/components/ui/context-menu'
import { CopySidebar } from '@/features/copies/CopySidebar'
import { CreateCopyDialog, type CreateCopyIntent } from '@/features/copies/CreateCopyDialog'
import { useCopyDetail } from '@/features/copies/queries'
import type { CopyDraft } from '@/features/copies/types'
import { useFile, useUpdateFile } from '@/features/library/queries'
import { ConvertDialog } from '@/features/convert/ConvertDialog'
import { useAddHistory, useFavorites } from '@/features/organization/queries'
import { FavoriteDialog } from '@/features/organization/FavoriteDialog'
import { TagManageDialog } from '@/features/organization/TagManageDialog'
import { AskPanel } from '@/features/ai/AskPanel'
import { ImageViewer, useImageEdit, type ImageEditState } from '@/features/reader/ImageViewer'
import { TextReader } from '@/features/reader/TextReader'
import { VideoPlayer } from '@/features/reader/VideoPlayer'
import { useIsNarrow } from '@/hooks/useMediaQuery'
import type { CopyItem, FileItem, TagTarget } from '@/lib/api'
import { filesApi } from '@/lib/api'
import { defaultLibrarySearch } from '@/lib/search'
import { MEDIA_LABELS } from '@/lib/utils'

export function ReaderPage() {
  const { fileId } = useParams({ from: '/reader/$fileId' })
  const search = useSearch({ from: '/reader/$fileId' })
  const navigate = useNavigate({ from: '/reader/$fileId' })
  const { data: file, isLoading } = useFile(fileId)
  const update = useUpdateFile()
  const addHistory = useAddHistory()
  const { open } = useContextMenu()
  const narrow = useIsNarrow()
  const [descOpen, setDescOpen] = React.useState(false)
  const [descText, setDescText] = React.useState('')
  const [sidebarOpen, setSidebarOpen] = React.useState(true)
  const [intent, setIntent] = React.useState<CreateCopyIntent | null>(null)
  const [tagTarget, setTagTarget] = React.useState<{ target: TagTarget; title: string } | null>(null)
  const [convertTarget, setConvertTarget] = React.useState<FileItem | null>(null)
  const [favTarget, setFavTarget] = React.useState<TagTarget | null>(null)
  const [askOpen, setAskOpen] = React.useState(false)
  const [askSelection, setAskSelection] = React.useState('')

  // 记录阅读历史：打开文件时写入一次
  const histRef = React.useRef<string | null>(null)
  React.useEffect(() => {
    if (!file) return
    const key = `${file.id}:${search.copyId || ''}`
    if (histRef.current === key) return
    histRef.current = key
    addHistory.mutate({
      target_type: search.copyId ? 'copy' : 'file',
      target_id: search.copyId || file.id,
      position: { p: search.p },
    })
  }, [file, search.copyId, search.p, addHistory])

  const activeCopyId = search.copyId
  const { data: activeCopy } = useCopyDetail(activeCopyId || undefined)
  const copyParams = activeCopy?.resolved_params

  const setSearch = (patch: Partial<typeof search>) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  // Q6：auto 时沿用文件持久开关，1/0 显式覆盖。
  const simplify =
    search.simplify === 'auto' ? (file?.simplify ?? false) : search.simplify === '1'

  // 创建副本：若当前正在查看副本，则「基于副本再建」（source_type=copy），参数由链合并。
  const sourceType: 'file' | 'copy' = activeCopyId ? 'copy' : 'file'
  const sourceId = activeCopyId || fileId
  const requestCreate = (draft: CopyDraft) =>
    setIntent({
      sourceType,
      sourceId,
      kind: draft.kind,
      params: draft.params,
      defaultTitle: draft.defaultTitle,
    })
  const requestCreateChild = (parent: CopyItem) =>
    setIntent({
      sourceType: 'copy',
      sourceId: parent.id,
      kind: parent.kind,
      params: {}, // 空参数 = 完全继承父副本，服务端按链合并
      defaultTitle: `${parent.title} · 副本`,
    })

  /**
   * 「建立副本…」（原件右键）真正创建副本：按文件类型用合法参数打开创建框。
   * - 图片/视频：用可校验通过的空编辑参数；
   * - 文本：取全文生成 text_excerpt 全文副本。
   */
  const requestPlainCopy = async () => {
    if (!file) return
    if (file.media_type === 'image') {
      requestCreate({ kind: 'image_edit', params: { zoom: 1 }, defaultTitle: `图片副本 · ${file.name}` })
      return
    }
    if (file.media_type === 'video') {
      requestCreate({ kind: 'video_edit', params: { muted: false, playback_rate: 1 }, defaultTitle: `视频副本 · ${file.name}` })
      return
    }
    if (file.media_type === 'text') {
      try {
        const r = await filesApi.text(file.id, {})
        const fullText = (r.paragraphs ?? []).join('\n').trim()
        if (!fullText) {
          setSidebarOpen(true)
          return
        }
        requestCreate({
          kind: 'text_excerpt',
          params: {
            text: fullText,
            start_offset: 0,
            end_offset: fullText.length,
            source_sha256: '',
          },
          defaultTitle: `全文副本 · ${file.name}`,
        })
      } catch {
        // 正文读取失败时回退：打开副本侧栏让用户操作
        setSidebarOpen(true)
      }
      return
    }
    // 其它类型：无副本派生能力，只展开侧栏
    setSidebarOpen(true)
  }

  // 图片编辑状态（受控，工具条在标题栏右侧）——仅对原件（非副本）启用。
  const imgEdit = useImageEdit(requestCreate, copyParams)
  const { data: allFavs } = useFavorites()

  // 裁剪预览阶段支持 Ctrl+Z 撤销。
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
      if (!imgEdit.editing || imgEdit.stage !== 'preview') return
      e.preventDefault()
      imgEdit.undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [imgEdit])

  // 旋转模式：进入后用方向键调整角度（← 减 / → 加，Ctrl 快捷 5°，实测单次 5° 手感更佳）。
  React.useEffect(() => {
    if (!imgEdit.rotateMode) return
    const step = (e: KeyboardEvent) => (e.shiftKey ? 15 : 5)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        imgEdit.setRotation((r) => (((r + step(e)) % 360) + 360) % 360)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        imgEdit.setRotation((r) => (((r - step(e)) % 360) + 360) % 360)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [imgEdit.rotateMode]) // eslint-disable-line react-hooks/exhaustive-deps

  // 若从右键“编辑图片”进入（URL ?edit=1），自动进入裁剪模式（仅首次）。
  const editBootRef = React.useRef(false)
  React.useEffect(() => {
    if (editBootRef.current) return
    if (search.edit === '1' && file && file.media_type === 'image' && !activeCopyId) {
      imgEdit.setEditing(true)
      editBootRef.current = true
    }
  }, [search.edit, file, activeCopyId, imgEdit])

  const onContextMenu = (e: React.MouseEvent) => {
    if (!file) return
    const items: ContextMenuItem[] = [
      {
        label: isFav ? '编辑收藏' : '收藏',
        icon: isFav ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />,
        onSelect: () => setFavTarget({ ...currFavTarget }),
      },
      {
        label: '写描述 / 剧情大纲',
        icon: <MoreHorizontal className="size-4" />,
        onSelect: () => { setDescText(file.description ?? ''); setDescOpen(true) },
      },
      ...(file.media_type === 'text'
        ? [{
            label: '繁简转换（每篇文本记住）',
            icon: <Languages className="size-4" />,
            onSelect: () => update.mutate({ id: file.id, data: { simplify: !file.simplify } }),
          } as ContextMenuItem]
        : []),
      {
        label: '打标签',
        icon: <Star className="size-4" />,
        onSelect: () =>
          setTagTarget({
            target: {
              target_type: activeCopy ? 'copy' : 'file',
              target_id: activeCopy ? activeCopy.id : file.id,
            },
            title: activeCopy?.title ?? file.name,
          }),
      },
      {
        label: '显示 / 隐藏副本栏',
        icon: <Layers className="size-4" />,
        onSelect: () => setSidebarOpen((v) => !v),
      },
      {
        label: activeCopyId ? '返回原件' : '建立副本…',
        icon: <Copy className="size-4" />,
        onSelect: () => activeCopyId
          ? setSearch({ copyId: '' })
          : void requestPlainCopy(),
      },
      ...(file.media_type === 'image'
        ? [{
            label: '编辑图片（裁剪 / 缩放）',
            icon: <Scissors className="size-4" />,
            // 原件与副本均可编辑裁剪；副本编辑后「创建副本」会基于当前副本再建新副本。
            onSelect: () => {
              imgEdit.setEditing(true)
            },
          } as ContextMenuItem]
        : []),
      ...(['video', 'image', 'text'].includes(file.media_type)
        ? [{
            label: '格式转换…',
            icon: <FileOutput className="size-4" />,
            onSelect: () => setConvertTarget(file),
          } as ContextMenuItem]
        : []),
      { label: '', separator: true },
      {
        label: '返回文件列表',
        icon: <ExternalLink className="size-4" />,
        onSelect: () => void navigate({
          to: '/library/$libraryId',
          params: { libraryId: file.library_id },
          search: defaultLibrarySearch,
        }),
      },
    ]
    open(e, items)
  }

  if (isLoading) return <Hint>加载中…</Hint>
  if (!file) return <Hint>文件不存在或已被移出索引。</Hint>

  // 当前目标（文件或副本）的已收藏记录：用于收藏框的编辑态与星标态。
  const currFavTarget: TagTarget = {
    target_type: activeCopyId ? 'copy' : 'file',
    target_id: activeCopyId || file.id,
  }
  const favExisting =
    favTarget && favTarget.target_id === currFavTarget.target_id && favTarget.target_type === currFavTarget.target_type
      ? (allFavs ?? []).find(
          (f) => f.target_type === currFavTarget.target_type && f.target_id === currFavTarget.target_id,
        ) ?? null
      : null
  const isFav = favExisting !== null

  const sidebar = sidebarOpen && !narrow ? (
    <CopySidebar
      fileId={file.id}
      activeCopyId={activeCopyId}
      onSelect={(id) => setSearch({ copyId: id })}
      onClose={() => setSidebarOpen(false)}
      onCreateChild={requestCreateChild}
    />
  ) : null

  return (
    <div className="relative flex h-full" onContextMenu={onContextMenu}>
      <div className="flex min-w-0 flex-1 flex-col">
        {/* 工具栏 */}
        <div className="flex shrink-0 items-center gap-2 border-b px-2 py-2 md:px-3">
          <Button variant="ghost" size="icon" onClick={() => void (search.from === 'organize'
            ? navigate({ to: '/organize' })
            : navigate({ to: '/library/$libraryId', params: { libraryId: file.library_id }, search: defaultLibrarySearch }))} aria-label="返回">
            <ArrowLeft className="size-4" />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">
              {file.name}
              {file.copy_count > 0 && <sup className="ml-0.5 text-xs text-primary">{file.copy_count}</sup>}
              {activeCopy && <span className="ml-1 text-xs text-primary">· {activeCopy.title}</span>}
            </p>
            <p className="truncate text-xs text-muted-foreground">{file.path}</p>
          </div>
          <Badge variant="secondary" className="hidden sm:inline-flex">{MEDIA_LABELS[file.media_type]}</Badge>
          {activeCopyId && (
            <Button variant="outline" size="sm" onClick={() => setSearch({ copyId: '' })}>
              返回原件
            </Button>
          )}
          {file.media_type === 'text' && !file.name.toLowerCase().endsWith('.docx') && (
            <div className="flex items-center gap-1.5 text-xs">
              <Languages className="size-4 text-muted-foreground" />
              <Switch checked={simplify} onCheckedChange={(v) => setSearch({ simplify: v ? '1' : '0' })} aria-label="繁简转换" />
            </div>
          )}
          <Button variant="ghost" size="icon" onClick={() => setFavTarget({ ...currFavTarget })} aria-label="收藏" title={isFav ? '编辑收藏' : '收藏'}>
            {isFav ? <BookmarkCheck className="size-4 fill-amber-400 text-amber-400" /> : <Bookmark className="size-4" />}
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setSidebarOpen((v) => !v)} aria-label="副本栏" title="副本栏">
            <Layers className="size-4" />
          </Button>
          {file.media_type === 'text' && (
            <Button variant="ghost" size="icon" onClick={() => setAskOpen((v) => !v)} aria-label="向模型提问" title="向模型提问">
              <Sparkles className="size-4" />
            </Button>
          )}
          {file.media_type === 'image' && (
            <ImageToolbar edit={imgEdit} openMenu={open} />
          )}
        </div>

        {/* 内容区 */}
        <div className="min-h-0 flex-1">
          <ReaderBody
            file={file}
            simplify={simplify}
            initialIndex={search.p}
            onIndexChange={(p) => setSearch({ p })}
            rate={search.rate}
            muted={search.muted === '1'}
            onRateChange={(rate) => setSearch({ rate })}
            onMutedChange={(m) => setSearch({ muted: m ? '1' : '0' })}
            onCreateCopy={requestCreate}
            copyParams={copyParams}
            copyParamsKey={activeCopyId}
            onSelectionChange={setAskSelection}
            imageEdit={imgEdit}
          />
        </div>

        {askOpen && (
          <AskPanel
            fileId={file.id}
            selectedText={askSelection}
            onClose={() => setAskOpen(false)}
          />
        )}
      </div>

      {sidebar}

      {/* 窄屏：副本栏以抽屉覆盖 */}
      {sidebarOpen && narrow && (
        <div className="absolute inset-0 z-20 bg-black/40" onClick={() => setSidebarOpen(false)}>
          <div className="absolute right-0 top-0 h-full" onClick={(e) => e.stopPropagation()}>
            <CopySidebar
              fileId={file.id}
              activeCopyId={activeCopyId}
              onSelect={(id) => { setSearch({ copyId: id }); setSidebarOpen(false) }}
              onClose={() => setSidebarOpen(false)}
              onCreateChild={requestCreateChild}
            />
          </div>
        </div>
      )}

      <CreateCopyDialog
        intent={intent}
        onClose={() => setIntent(null)}
        onCreated={(id) => setSearch({ copyId: id })}
      />

      <Dialog open={descOpen} onClose={() => setDescOpen(false)} title="描述 / 剧情大纲">
        <textarea value={descText} onChange={(e) => setDescText(e.target.value)} rows={6}
          className="w-full rounded-md border border-input bg-background p-2 text-sm" />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDescOpen(false)}>取消</Button>
          <Button onClick={() => { update.mutate({ id: file.id, data: { description: descText } }); setDescOpen(false) }}>保存</Button>
        </div>
      </Dialog>

      {tagTarget && (
        <TagManageDialog
          open={!!tagTarget}
          onClose={() => setTagTarget(null)}
          target={tagTarget.target}
          title={tagTarget.title}
        />
      )}

      {convertTarget && (
        <ConvertDialog
          open={!!convertTarget}
          onClose={() => setConvertTarget(null)}
          file={convertTarget}
        />
      )}

      {favTarget && (
        <FavoriteDialog
          open={!!favTarget}
          onClose={() => setFavTarget(null)}
          target={favTarget}
          title={
            favTarget.target_type === 'copy'
              ? (activeCopy?.title ?? file.name)
              : file.name
          }
          existing={favExisting}
        />
      )}
    </div>
  )
}

function ReaderBody({
  file, simplify, initialIndex, onIndexChange, rate, muted, onRateChange, onMutedChange,
  onCreateCopy, copyParams, copyParamsKey, onSelectionChange, imageEdit,
}: {
  file: FileItem
  simplify: boolean
  initialIndex: number
  onIndexChange: (i: number) => void
  rate: number
  muted: boolean
  onRateChange: (r: number) => void
  onMutedChange: (m: boolean) => void
  onCreateCopy: (draft: CopyDraft) => void
  copyParams?: Record<string, unknown>
  copyParamsKey: string
  onSelectionChange: (text: string) => void
  imageEdit: ImageEditState
}) {
  const common = { onCreateCopy, copyParams }
  switch (file.media_type) {
    case 'text':
      return (
        <TextReader
          key={copyParamsKey}
          fileId={file.id}
          isDocx={file.name.toLowerCase().endsWith('.docx')}
          simplify={simplify}
          initialIndex={initialIndex}
          onIndexChange={onIndexChange}
          onSelectionChange={onSelectionChange}
          {...common}
        />
      )
    case 'image':
      return <ImageViewer key={copyParamsKey} fileId={file.id} name={file.name} edit={imageEdit} copyParams={copyParams} />
    case 'animation':
      // 需求：动图暂不提供修改能力（只读查看，不产出编辑副本）。
      return <ImageViewer key={copyParamsKey} fileId={file.id} name={file.name} copyParams={copyParams} />
    case 'video':
      return (
        <VideoPlayer
          key={copyParamsKey}
          fileId={file.id} name={file.name} rate={rate} muted={muted}
          onRateChange={onRateChange} onMutedChange={onMutedChange}
          {...common}
        />
      )
    default:
      return <Hint>暂不支持预览此类型，请下载后查看。</Hint>
  }
}

function Hint({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">{children}</div>
}

/** 图片编辑工具条（原件查看/编辑态）：放标题栏右侧，核心缩放常显，旋转/翻转/复位/保存折叠到“⋯”。
 *  缩放不设上限（任意倍数）。点击“裁剪”进入/退出剪裁模式。 */
/** 任意角度旋转控件：拖动滑块（鼠标拖动）+ 数字输入精确角度。 */
function AngleControl({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const norm = ((value % 360) + 360) % 360
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
      <RotateCw className="size-4 shrink-0" />
      <input
        type="range"
        min={0}
        max={359}
        step={1}
        value={Math.round(norm)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-20 cursor-pointer accent-foreground"
        title="拖动旋转角度"
        aria-label="旋转角度滑块"
      />
      <input
        type="number"
        min={0}
        max={359}
        value={Math.round(norm)}
        onChange={(e) => {
          const v = Number(e.target.value)
          if (!Number.isNaN(v)) onChange(((v % 360) + 360) % 360)
        }}
        className="h-7 w-14 rounded border bg-transparent px-1 text-center text-xs tabular-nums"
        title="输入旋转角度"
        aria-label="旋转角度"
      />
      <span>°</span>
    </span>
  )
}

/** 图片编辑工具条（原件/编辑态）：放标题栏右侧。
 *  查看态：缩放 + 任意角度旋转 + 裁剪入口；编辑态（框选/预览）专注裁剪与创建副本。 */
function ImageToolbar({
  edit,
  openMenu,
}: {
  edit: ImageEditState
  openMenu: (e: React.MouseEvent, items: ContextMenuItem[]) => void
}) {
  const menuItems = (e: React.MouseEvent): ContextMenuItem[] => {
    e.preventDefault()
    return [
      { label: '旋转 90°', icon: <RotateCw className="size-4" />, onSelect: () => { edit.setRotateMode(true); edit.setRotation((r) => (((r + 90) % 360) + 360) % 360) } },
      { label: '水平翻转', icon: <Scissors className="size-4" />, onSelect: edit.flip },
      { label: '复位', icon: <RotateCcw className="size-4" />, onSelect: edit.reset },
    ]
  }

  // 编辑·框选阶段：拖框选区 → 应用裁剪
  if (edit.editing && edit.stage === 'select') {
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        <Button variant="ghost" size="sm" onClick={() => edit.setEditing(false)} title="退出裁剪" aria-label="取消">
          取消
        </Button>
        <Button size="sm" onClick={edit.createCopy} title="直接创建当前图片的编辑副本">
          <Copy className="size-4" />
          <span className="hidden sm:inline">创建副本</span>
        </Button>
        <Button size="sm" onClick={edit.applyCrop} title="应用裁剪并预览（Ctrl+Z 可撤销）" aria-label="应用裁剪">
          <Scissors className="size-4" />
          <span className="hidden sm:inline">应用裁剪</span>
        </Button>
      </div>
    )
  }

  // 编辑·预览阶段：显示裁剪结果 + 任意角度旋转 + 撤销 + 创建副本
  if (edit.editing && edit.stage === 'preview') {
    return (
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <Button variant="ghost" size="sm" onClick={() => { edit.reset(); edit.setEditing(false) }} title="取消并放弃当前编辑，回到原图" aria-label="取消">
          取消
        </Button>
        <Button variant="ghost" size="sm" onClick={edit.undo} disabled={!edit.canUndo} title="撤销（Ctrl+Z）" aria-label="撤销">
          <Undo2 className="size-4" />
          <span className="hidden sm:inline">撤销</span>
        </Button>
        {edit.rotateMode ? (
          <AngleControl value={edit.rotation} onChange={(v) => edit.setRotation(v)} />
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => edit.setRotateMode((v) => !v)}
            title="进入旋转模式（方向键调整）"
            aria-label="旋转"
          >
            <RotateCw className="size-4" />
            <span className="hidden sm:inline">旋转</span>
          </Button>
        )}
        <Button size="sm" onClick={edit.createCopy} title="把当前裁剪/旋转结果创建为编辑副本" aria-label="创建副本">
          <Copy className="size-4" />
          <span className="hidden sm:inline">创建副本</span>
        </Button>
      </div>
    )
  }

  // 查看态
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-0.5">
      <Button variant="ghost" size="icon" onClick={edit.zoomOut} aria-label="缩小" title="缩小">
        <ZoomOut className="size-4" />
      </Button>
      <span className="w-11 text-center text-xs tabular-nums">{Math.round(edit.zoom * 100)}%</span>
      <Button variant="ghost" size="icon" onClick={edit.zoomIn} aria-label="放大" title="放大">
        <ZoomIn className="size-4" />
      </Button>
      {/* 旋转：点击进入旋转模式（方向键调整），再次点击退出 */}
      <Button
        variant={edit.rotateMode ? 'default' : 'ghost'}
        size="icon"
        aria-label="旋转"
        title={edit.rotateMode ? '退出旋转模式' : '进入旋转模式（方向键调整角度）'}
        onClick={() => edit.setRotateMode((v) => !v)}
      >
        <RotateCw className="size-4" />
      </Button>
      {edit.rotateMode && (
        <span className="shrink-0 text-xs text-muted-foreground hidden md:inline">
          {Math.round(((edit.rotation % 360) + 360) % 360)}° · ←→
        </span>
      )}
      <Button variant="default" size="sm" onClick={() => edit.setEditing(true)} aria-label="裁剪" title="进入框选裁剪">
        <Scissors className="size-4" />
        <span className="hidden sm:inline">裁剪</span>
      </Button>
      {/* 折叠：旋转90 / 翻转 / 复位 */}
      <Button
        variant="ghost"
        size="icon"
        aria-label="更多图片操作"
        title="更多操作"
        onClick={(e) => openMenu(e, menuItems(e))}
      >
        <MoreHorizontal className="size-4" />
      </Button>
    </div>
  )
}
