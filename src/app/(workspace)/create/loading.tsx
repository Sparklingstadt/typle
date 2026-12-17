import EditorLoading from "@/components/WordListEditorPage/EditorLoading"
import WordListEditorPage from "@/components/WordListEditorPage/WordListEditorPage"

// Prefetched with the links here, so a click shows it at once; the page shows the same while it reads the workspace.
export default function Loading() {
  return <WordListEditorPage><EditorLoading /></WordListEditorPage>
}
