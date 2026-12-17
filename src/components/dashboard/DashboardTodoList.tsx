import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { useMeetingTodos, type MeetingTodo } from "@/hooks/useMeetingTodos";
import { useAuth } from "@/hooks/useAuth";
import { Plus, Trash2, CalendarPlus, Edit2, Save, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { getVirtualRange } from "@/lib/virtualList";
import { AddMeetingDialog } from "@/components/timeline/AddMeetingDialog";

const ITEM_HEIGHT = 96;

function VirtualList({
  items,
  className,
  emptyText,
  renderItem,
}: {
  items: MeetingTodo[];
  className?: string;
  emptyText: string;
  renderItem: (todo: MeetingTodo) => React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setViewportHeight(el.clientHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  if (items.length === 0) {
    return <p className={cn("py-4 text-center text-xs text-muted-foreground", className)}>{emptyText}</p>;
  }

  const { start, end } = getVirtualRange({
    count: items.length,
    itemHeight: ITEM_HEIGHT,
    scrollTop,
    viewportHeight,
  });

  return (
    <div
      ref={ref}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      className={cn("overflow-y-auto", className)}
      role="list"
    >
      <div style={{ height: items.length * ITEM_HEIGHT, position: "relative" }}>
        {items.slice(start, end).map((todo, index) => (
          <div
            key={todo.id}
            role="listitem"
            style={{ position: "absolute", top: (start + index) * ITEM_HEIGHT, left: 0, right: 0, height: ITEM_HEIGHT }}
            className="pb-2"
          >
            {renderItem(todo)}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardTodoList() {
  const { user } = useAuth();
  const { todos, isLoading, createTodo, toggleTodo, deleteTodo, updateTodo } = useMeetingTodos();
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [listView, setListView] = useState<"pending" | "completed">("pending");
  const [convertTodo, setConvertTodo] = useState<MeetingTodo | null>(null);

  const handleAdd = () => {
    if (!title.trim() || !user) return;
    createTodo.mutate({
      title: title.trim(),
      description: description.trim(),
      created_by: user.id,
    });
    setTitle("");
    setDescription("");
    setShowForm(false);
    setListView("pending");
  };

  const pendingTodos = todos.filter((todo) => !todo.is_completed);
  const completedTodos = todos.filter((todo) => todo.is_completed);
  const visibleTodos = listView === "pending" ? pendingTodos : completedTodos;

  const renderTodo = (todo: MeetingTodo) => (
    <TodoItem
      todo={todo}
      onToggle={() => toggleTodo.mutate({ id: todo.id, is_completed: !todo.is_completed })}
      onDelete={() => deleteTodo.mutate(todo.id)}
      onConvert={!todo.is_completed ? () => setConvertTodo(todo) : undefined}
      onUpdate={(nextTitle, nextDescription) =>
        updateTodo.mutate({ id: todo.id, title: nextTitle, description: nextDescription })
      }
    />
  );

  return (
    <>
      <Card className="flex h-[300px] min-h-0 flex-col overflow-hidden">
        <CardContent className="flex min-h-0 flex-1 flex-col gap-2 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">📋 To-Do List</h3>
            <div className="flex flex-wrap items-center gap-1">
              <Button
                size="sm"
                variant={listView === "pending" ? "secondary" : "ghost"}
                className="h-7 px-2 text-xs"
                aria-pressed={listView === "pending"}
                onClick={() => setListView("pending")}
              >
                Aktif {pendingTodos.length}
              </Button>
              <Button
                size="sm"
                variant={listView === "completed" ? "secondary" : "ghost"}
                className="h-7 px-2 text-xs"
                aria-pressed={listView === "completed"}
                onClick={() => setListView("completed")}
              >
                Done {completedTodos.length}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="ml-1 h-7 gap-1 px-2"
                onClick={() => setShowForm((open) => !open)}
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah
              </Button>
            </div>
          </div>

          {showForm && (
            <div className="shrink-0 space-y-2 rounded-md border bg-muted/30 p-3">
              <div>
                <Label className="text-xs" htmlFor="dashboard-todo-title">Judul *</Label>
                <Input
                  id="dashboard-todo-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Judul to-do..."
                  className="h-8 text-sm"
                  onKeyDown={(event) => event.key === "Enter" && handleAdd()}
                />
              </div>
              <div>
                <Label className="text-xs" htmlFor="dashboard-todo-description">Deskripsi (opsional)</Label>
                <Textarea
                  id="dashboard-todo-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Catatan tambahan..."
                  rows={2}
                  className="text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowForm(false);
                    setTitle("");
                    setDescription("");
                  }}
                >
                  Batal
                </Button>
                <Button size="sm" onClick={handleAdd} disabled={!title.trim()}>
                  Simpan
                </Button>
              </div>
            </div>
          )}

          {isLoading ? (
            <p className="py-4 text-center text-xs text-muted-foreground">Memuat...</p>
          ) : (
            <VirtualList
              items={visibleTodos}
              className="min-h-0 flex-1 pr-1"
              emptyText={listView === "pending" ? "Belum ada to-do" : "Belum ada to-do selesai"}
              renderItem={renderTodo}
            />
          )}
        </CardContent>
      </Card>

      <AddMeetingDialog
        open={!!convertTodo}
        onOpenChange={(open) => {
          if (!open) setConvertTodo(null);
        }}
        defaultDate={format(new Date(), "yyyy-MM-dd")}
        defaultTitle={convertTodo?.title}
        defaultDescription={convertTodo?.description}
        onCreated={(meetingId) => {
          if (convertTodo && meetingId) {
            toggleTodo.mutate({ id: convertTodo.id, is_completed: true });
          }
          setConvertTodo(null);
        }}
      />
    </>
  );
}

function TodoItem({
  todo,
  onToggle,
  onDelete,
  onConvert,
  onUpdate,
}: {
  todo: MeetingTodo;
  onToggle: () => void;
  onDelete: () => void;
  onConvert?: () => void;
  onUpdate: (title: string, description?: string) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(todo.title);
  const [editDescription, setEditDescription] = useState(todo.description || "");

  const handleSave = () => {
    if (!editTitle.trim()) return;
    onUpdate(editTitle.trim(), editDescription.trim());
    setIsEditing(false);
  };

  const handleCancel = () => {
    setEditTitle(todo.title);
    setEditDescription(todo.description || "");
    setIsEditing(false);
  };

  // shortcut: mode edit hilang saat item di-scroll keluar viewport; pindah ke dialog bila dikeluhkan.
  if (isEditing) {
    return (
      <div className="flex h-full flex-col justify-between gap-1 rounded-md border border-primary/30 bg-primary/5 p-2">
        <Input
          value={editTitle}
          onChange={(event) => setEditTitle(event.target.value)}
          className="h-6 text-xs"
          onKeyDown={(event) => event.key === "Enter" && handleSave()}
          autoFocus
          aria-label="Judul to-do"
        />
        <Input
          value={editDescription}
          onChange={(event) => setEditDescription(event.target.value)}
          className="h-6 text-xs"
          placeholder="Deskripsi"
          aria-label="Deskripsi to-do"
        />
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={handleCancel} className="h-6 gap-1 px-2 text-[11px]">
            <X className="h-3 w-3" /> Batal
          </Button>
          <Button size="sm" onClick={handleSave} disabled={!editTitle.trim()} className="h-6 gap-1 px-2 text-[11px]">
            <Save className="h-3 w-3" /> Simpan
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex h-full items-start gap-2 rounded-md border p-2 transition-colors",
        todo.is_completed && "bg-muted/40 opacity-70",
      )}
    >
      <Checkbox
        checked={todo.is_completed}
        onCheckedChange={onToggle}
        className="mt-0.5"
        aria-label={`Tandai ${todo.title} ${todo.is_completed ? "belum selesai" : "selesai"}`}
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className={cn("truncate text-sm font-medium", todo.is_completed && "text-muted-foreground line-through")}>
          {todo.title}
        </p>
        {todo.description && <p className="line-clamp-1 text-xs text-muted-foreground">{todo.description}</p>}
        <div className="flex items-center gap-2">
          <Badge variant={todo.is_completed ? "secondary" : "outline"} className="px-1.5 py-0 text-[10px]">
            {todo.is_completed ? "Done" : "Tentatif"}
          </Badge>
          {todo.converted_meeting_id && (
            <Badge className="border-blue-200 bg-blue-500/10 px-1.5 py-0 text-[10px] text-blue-600">Dijadwalkan</Badge>
          )}
          <span className="text-[10px] text-muted-foreground">
            {format(new Date(todo.created_at), "d MMM yyyy", { locale: localeId })}
          </span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {!todo.is_completed && onConvert && (
          <Button variant="ghost" size="icon" className="h-7 w-7" title="Jadwalkan sebagai Meeting" onClick={onConvert}>
            <CalendarPlus className="h-3.5 w-3.5" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-foreground"
          title="Edit"
          onClick={() => setIsEditing(true)}
        >
          <Edit2 className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-destructive hover:text-destructive"
          title="Hapus"
          onClick={onDelete}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
