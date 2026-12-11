import { CornerDownRight, Pencil, SendHorizontal, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MoreHorizontal } from 'lucide-react';

interface TimelineRowActionsProps {
  label: string;
  canEdit: boolean;
  canRequestEdit: boolean;
  canAddSubtask: boolean;
  pendingRequest?: boolean;
  onEdit: () => void;
  onRequestEdit: () => void;
  onRequestDelete?: () => void;
  onAddSubtask: () => void;
  onDelete: () => void;
}

export function TimelineRowActions({
  label,
  canEdit,
  canRequestEdit,
  canAddSubtask,
  pendingRequest = false,
  onEdit,
  onRequestEdit,
  onRequestDelete,
  onAddSubtask,
  onDelete,
}: TimelineRowActionsProps) {
  if (!canEdit && !canRequestEdit) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 text-muted-foreground opacity-0 transition-opacity focus-visible:opacity-100 group-hover/row:opacity-100 group-focus-within/row:opacity-100 data-[state=open]:opacity-100"
          aria-label={`Aksi untuk ${label}`}
          onClick={(event) => event.stopPropagation()}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {canEdit && (
          <DropdownMenuItem onClick={onEdit} className="gap-2">
            <Pencil className="h-3.5 w-3.5" />
            Edit task
          </DropdownMenuItem>
        )}
        {canRequestEdit && (
          <DropdownMenuItem onClick={onRequestEdit} className="gap-2">
            <SendHorizontal className="h-3.5 w-3.5" />
            Ajukan perubahan
          </DropdownMenuItem>
        )}
        {canRequestEdit && onRequestDelete && (
          <DropdownMenuItem
            onClick={pendingRequest ? undefined : onRequestDelete}
            disabled={pendingRequest}
            className="gap-2"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {pendingRequest ? 'Menunggu persetujuan' : 'Ajukan hapus'}
          </DropdownMenuItem>
        )}
        {canEdit && canAddSubtask && (
          <DropdownMenuItem onClick={onAddSubtask} className="gap-2">
            <CornerDownRight className="h-3.5 w-3.5" />
            Tambah subtask
          </DropdownMenuItem>
        )}
        {canEdit && (
          <DropdownMenuItem onClick={onDelete} className="gap-2 text-destructive focus:text-destructive">
            <Trash2 className="h-3.5 w-3.5" />
            Hapus
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
