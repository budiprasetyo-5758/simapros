import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { useMeetings, type Meeting } from '@/hooks/useMeetings';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Clock, Download, Trash2, FolderKanban, ExternalLink, Plus, Pencil, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { MeetingDetailDialog } from './MeetingDetailDialog';
import { EditMeetingDialog } from './EditMeetingDialog';
import { AddMeetingDialog } from './AddMeetingDialog';
import { MeetingTodoList } from './MeetingTodoList';
import { parseAttachmentUrls, attachmentFileName } from '@/lib/attachmentFiles';

export function MeetingHistoryView() {
  const { isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'upcoming' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState('10');
  const [page, setPage] = useState(0);
  const [selectedMeeting, setSelectedMeeting] = useState<(Meeting & { projectTitle?: string }) | null>(null);
  const [editMeeting, setEditMeeting] = useState<Meeting | null>(null);
  const [showAddDialog, setShowAddDialog] = useState(false);

  const { meetings, isLoading, deleteMeeting } = useMeetings({
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    projectId: projectFilter === 'all' ? undefined : projectFilter,
  });

  const { data: projects = [] } = useQuery({
    queryKey: ['meeting-filter-projects'],
    queryFn: async () => {
      const { data } = await supabase
        .from('projects')
        .select('id, title')
        .in('status', ['approved', 'active'])
        .order('title');
      return data || [];
    },
  });

  const filteredMeetings = useMemo(() => {
    const today = format(new Date(), 'yyyy-MM-dd');
    const query = searchQuery.trim().toLocaleLowerCase();
    return meetings.filter(meeting => {
      if (statusFilter === 'upcoming' && meeting.meeting_date < today) return false;
      if (statusFilter === 'completed' && meeting.meeting_date >= today) return false;
      if (!query) return true;
      const projectTitle = projects.find(project => project.id === meeting.project_id)?.title || '';
      return [meeting.title, meeting.description, projectTitle, meeting.meeting_time]
        .some(value => value?.toLocaleLowerCase().includes(query));
    });
  }, [meetings, projects, searchQuery, statusFilter]);

  useEffect(() => setPage(0), [searchQuery, startDate, endDate, projectFilter, statusFilter, pageSize]);

  const pageCount = Math.ceil(filteredMeetings.length / Number(pageSize));
  const paginatedMeetings = filteredMeetings.slice(page * Number(pageSize), (page + 1) * Number(pageSize));

  return (
    <>
    <MeetingTodoList />
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="relative w-full">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input id="meeting-search" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Cari meeting berdasarkan judul, deskripsi, atau project..." className="h-10 w-full pl-10" aria-label="Cari meeting" />
        </div>
      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label className="text-xs">Dari Tanggal</Label>
          <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="w-[160px]" />
        </div>
        <div>
          <Label className="text-xs">Sampai Tanggal</Label>
          <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="w-[160px]" />
        </div>
        <div>
          <Label className="text-xs">Project</Label>
          <Select value={projectFilter} onValueChange={setProjectFilter}>
            <SelectTrigger className="w-[200px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua Project</SelectItem>
              {projects.map(p => (
                <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">Status</Label>
          <Select value={statusFilter} onValueChange={(v: 'all' | 'upcoming' | 'completed') => setStatusFilter(v)}>
            <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua</SelectItem>
              <SelectItem value="upcoming">Akan Datang</SelectItem>
              <SelectItem value="completed">Sudah Selesai</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs" htmlFor="meeting-page-size">Tampilkan</Label>
          <Select value={pageSize} onValueChange={setPageSize}>
            <SelectTrigger id="meeting-page-size" className="w-[100px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="10">10 data</SelectItem>
              <SelectItem value="25">25 data</SelectItem>
              <SelectItem value="50">50 data</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {(startDate || endDate || projectFilter !== 'all' || statusFilter !== 'all' || searchQuery) && (
          <Button variant="ghost" size="sm" onClick={() => { setStartDate(''); setEndDate(''); setProjectFilter('all'); setStatusFilter('all'); setSearchQuery(''); }}>
            Reset Filter
          </Button>
        )}
        <div className="ml-auto">
          <Button variant="outline" size="sm" className="gap-2" onClick={() => setShowAddDialog(true)}>
            <Plus className="w-4 h-4" />
            Tambah Meeting
          </Button>
        </div>
      </div>
      </div>

      {/* Meeting List */}
      {isLoading ? (
        <p className="text-sm text-muted-foreground py-8 text-center" role="status">Memuat daftar meeting...</p>
      ) : meetings.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">Belum ada meeting</p>
      ) : filteredMeetings.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">Tidak ada meeting yang sesuai pencarian atau filter.</p>
      ) : (
        <div className="space-y-3">
          {paginatedMeetings.map(meeting => {
            const today = format(new Date(), 'yyyy-MM-dd');
            const project = projects.find(p => p.id === meeting.project_id);
            return (
              <Card
                key={meeting.id}
                className="cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => setSelectedMeeting({ ...meeting, projectTitle: project?.title })}
              >
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 flex-1 min-w-0">
                      <h4 className="font-semibold text-sm text-card-foreground">{meeting.title}</h4>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        {meeting.meeting_date >= today ? (
                          <Badge className="bg-blue-500/10 text-blue-600 border-blue-200 hover:bg-blue-500/10 text-[10px] px-1.5 py-0">Akan Datang</Badge>
                        ) : (
                          <Badge className="bg-green-500/10 text-green-600 border-green-200 hover:bg-green-500/10 text-[10px] px-1.5 py-0">Selesai</Badge>
                        )}
                        <span className="flex items-center gap-1">
                          <CalendarDays className="w-3 h-3" />
                          {format(new Date(meeting.meeting_date), 'd MMMM yyyy', { locale: localeId })}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {meeting.meeting_time?.slice(0, 5)}
                        </span>
                        {project && (
                          <Badge variant="outline" className="text-xs gap-1">
                            <FolderKanban className="w-3 h-3" />
                            {project.title}
                          </Badge>
                        )}
                      </div>
                      {meeting.description && (
                        <p className="text-xs text-muted-foreground mt-1">{meeting.description}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                      {meeting.project_id && (
                        <Button variant="ghost" size="icon" title="Lihat di Project" onClick={() => navigate(`/project/${meeting.project_id}`)}>
                          <ExternalLink className="w-4 h-4" />
                        </Button>
                      )}
                      <Button variant="ghost" size="icon" title="Edit Meeting" onClick={() => setEditMeeting(meeting)}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                      {parseAttachmentUrls(meeting.attachment_url).map(url => (
                        <Button key={url} variant="ghost" size="icon" asChild>
                          <a href={url} target="_blank" rel="noopener noreferrer" title={`Download ${attachmentFileName(url)}`}>
                            <Download className="w-4 h-4" />
                          </a>
                        </Button>
                      ))}
                      {isSuperAdmin && (
                        <Button variant="ghost" size="icon" onClick={() => deleteMeeting.mutate(meeting.id)} className="text-destructive hover:text-destructive">
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <p className="text-sm text-muted-foreground">
              Menampilkan {page * Number(pageSize) + 1}-{Math.min((page + 1) * Number(pageSize), filteredMeetings.length)} dari {filteredMeetings.length} meeting
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setPage(current => current - 1)} disabled={page === 0}>
                <ChevronLeft className="mr-1 h-4 w-4" /> Sebelumnya
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPage(current => current + 1)} disabled={page + 1 >= pageCount}>
                Berikutnya <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>

    <MeetingDetailDialog
      open={!!selectedMeeting}
      onOpenChange={(open) => { if (!open) setSelectedMeeting(null); }}
      meeting={selectedMeeting}
      onEdit={(m) => { setSelectedMeeting(null); setEditMeeting(m); }}
    />

    <EditMeetingDialog
      open={!!editMeeting}
      onOpenChange={(open) => { if (!open) setEditMeeting(null); }}
      meeting={editMeeting}
    />

    <AddMeetingDialog
      open={showAddDialog}
      onOpenChange={setShowAddDialog}
      defaultDate={format(new Date(), 'yyyy-MM-dd')}
    />
    </>
  );
}
