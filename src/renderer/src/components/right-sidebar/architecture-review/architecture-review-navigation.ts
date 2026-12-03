import { useAppStore } from '@/store/index'
import { joinPath } from '@/lib/path'
import type {
  ArchitectureReviewFileChange,
  ArchitectureReviewSnapshot
} from '../../../../../shared/architecture-review/architecture-review-types'
import { detectLanguage } from '../../../../../shared/editor-language/editor-language-detect'

export function openArchitectureFileAtLine(
  worktreeId: string,
  worktreePath: string,
  relativePath: string,
  line?: number
): void {
  if (!worktreeId || !worktreePath) {
    return
  }
  const absPath = joinPath(worktreePath, relativePath)
  const language = detectLanguage(relativePath)
  useAppStore.getState().openFile({
    filePath: absPath,
    relativePath,
    worktreeId,
    language,
    mode: 'edit'
  })
  if (line && line > 0) {
    requestAnimationFrame(() => {
      useAppStore.getState().setPendingEditorReveal({
        filePath: absPath,
        line,
        column: 1,
        matchLength: 0
      })
    })
  }
}

export function openArchitectureFileDiff(
  worktreeId: string,
  worktreePath: string,
  change: ArchitectureReviewFileChange,
  snapshot: ArchitectureReviewSnapshot | null
): void {
  if (!worktreeId || !worktreePath) {
    return
  }
  const absPath = joinPath(worktreePath, change.path)
  const language = detectLanguage(change.path)
  const store = useAppStore.getState()
  const bc = snapshot?.branchComparison
  if (bc?.baseOid && bc.headOid) {
    store.openBranchDiff(
      worktreeId,
      worktreePath,
      {
        path: change.path,
        status: change.status,
        ...(change.previousPath ? { oldPath: change.previousPath } : {}),
        added: change.additions,
        removed: change.deletions
      },
      {
        baseRef: bc.baseRef,
        baseOid: bc.baseOid,
        compareRef: bc.targetRef,
        headOid: bc.headOid,
        mergeBase: bc.baseOid
      },
      language
    )
    return
  }
  if (change.area === 'untracked') {
    store.openFile({
      filePath: absPath,
      relativePath: change.path,
      worktreeId,
      language,
      mode: 'edit'
    })
    return
  }
  store.openDiff(
    worktreeId,
    absPath,
    change.path,
    language,
    change.area === 'staged',
    change.previousPath ? { oldPath: change.previousPath } : undefined
  )
}
