import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, ArrowLeft, Crown, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { usePicOptions } from '@/hooks/usePicOptions';
import { useAuth } from '@/hooks/useAuth';
import { useMasterProyek } from '@/hooks/useMasterProyek';
import { useUnitKerja } from '@/hooks/useUnitKerja';
import { useToast } from '@/hooks/use-toast';
import { useProjectDraft } from '@/hooks/useProjectDraft';
import { ProjectDraftList } from '@/components/project/ProjectDraftList';
import { SimpleLayout } from '@/components/layout/SimpleLayout';
import { validateProjectForm } from '@/lib/validations/project';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
export default function AdminSubmitProject() {
  const navigate = useNavigate();
  const {
    user,
    isSuperAdmin,
    loading: authLoading
  } = useAuth();
  const {
    masterProyek,
    loading: masterLoading
  } = useMasterProyek();
  const {
    unitKerja,
    loading: unitLoading
  } = useUnitKerja();
  const {
    toast
  } = useToast();
  const {
    activePicOptions,
    loading: picLoading
  } = usePicOptions('project');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEditingForm, setIsEditingForm] = useState(false);
  const [unitDialogOpen, setUnitDialogOpen] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [isAddingUnit, setIsAddingUnit] = useState(false);
  const {
    formData,
    setFormData,
    drafts,
    activeDraftId,
    isDraftLoading,
    isSavingDraft,
    deletingDraftId,
    saveDraft,
    loadDraft,
    startNewDraft,
    deleteDraft,
    clearDraft,
  } = useProjectDraft(isSuperAdmin ? user?.id : undefined, 'admin', () => ({
    title: '',
    description: '',
    unit: '',
    start_date: '',
    end_date: '',
    master_proyek_id: '',
    requester_name: '',
    pic: ''
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Data lama bisa punya nama unit/divisi di pic_options dengan pic_type 'project',
  // jadi buang yang namanya sudah ada di master unit kerja.
  const picOptions = activePicOptions.filter(opt => !unitKerja.some(unit => unit.name === opt.name));
  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
    if (!authLoading && !isSuperAdmin) {
      navigate('/');
    }
  }, [user, authLoading, isSuperAdmin, navigate]);
  const handleSubmit = async (e: React.FormEvent, skipEvaluation = false) => {
    e.preventDefault();
    if (!user || !isSuperAdmin || isDraftLoading || isSavingDraft || isSubmitting) return;
    const validation = validateProjectForm(formData);
    if (!validation.success) {
      setErrors(validation.errors || {});
      return;
    }
    if (!formData.master_proyek_id) {
      setErrors(prev => ({
        ...prev,
        master_proyek_id: 'Pilih proyek terlebih dahulu'
      }));
      return;
    }
    if (!formData.requester_name.trim()) {
      setErrors(prev => ({
        ...prev,
        requester_name: 'Nama pemohon wajib diisi'
      }));
      return;
    }
    if (!formData.pic) {
      setErrors(prev => ({
        ...prev,
        pic: 'PIC wajib dipilih'
      }));
      return;
    }
    setErrors({});
    setIsSubmitting(true);
    const validatedData = validation.data!;

    // "Buat & Evaluasi" masuk antrean Tier 2. Tombol "Buat" menerbitkan
    // langsung, khusus Super Admin (dijaga trigger protect_project_status_governance).
    const {
      data,
      error
    } = await supabase.from('projects').insert({
      title: validatedData.title,
      description: validatedData.description,
      unit: formData.unit || 'Unit Default',
      priority: 'medium',
      start_date: validatedData.start_date,
      end_date: validatedData.end_date,
      master_proyek_id: formData.master_proyek_id,
      requester_id: user!.id,
      requester_name: formData.requester_name,
      status: skipEvaluation ? 'approved' : 'pending',
      project_stage: 'planning',
      pic: formData.pic
    }).select('id').single();
    if (!error) {
      await clearDraft();
      if (skipEvaluation) {
        toast({
          title: 'Proyek Berhasil Dibuat',
          description: 'Proyek langsung masuk portofolio tanpa evaluasi Tier 2.'
        });
        navigate(`/project/${data.id}`);
      } else {
        toast({
          title: 'Usulan Proyek Berhasil Dibuat',
          description: 'Usulan masuk antrean evaluasi Tier 2 untuk dinilai dan diputuskan.'
        });
        navigate('/approval');
      }
    } else {
      setIsSubmitting(false);
      toast({
        title: 'Gagal Membuat Proyek',
        description: error.message || 'Terjadi kesalahan. Silakan coba lagi.',
        variant: 'destructive'
      });
    }
  };
  if (authLoading || isDraftLoading || masterLoading || picLoading || unitLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>;
  }

  const showingDraftList = drafts.length > 0 && !isEditingForm;

  const handleSaveDraft = async () => {
    const saved = await saveDraft();
    if (saved) setIsEditingForm(false);
  };

  if (showingDraftList) {
    return (
      <SimpleLayout>
        <ProjectDraftList
          heading="Pengajuan Proyek (Admin)"
          subheading="Pilih draft untuk melanjutkan, atau klik tombol + untuk membuat pengajuan baru."
          drafts={drafts}
          deletingDraftId={deletingDraftId}
          mapDraft={(draft) => {
            const categoryName = masterProyek.find((mp) => mp.id === draft.formData.master_proyek_id)?.name;
            const subtitleParts = [categoryName, draft.formData.unit].filter(Boolean);
            return {
              id: draft.id,
              title: draft.formData.title,
              subtitle: subtitleParts.join(' · ') || undefined,
              description: draft.formData.description,
              updatedAt: draft.updatedAt,
            };
          }}
          onBack={() => navigate('/')}
          onLoadDraft={(draftId) => {
            setErrors({});
            loadDraft(draftId);
            setIsEditingForm(true);
          }}
          onDeleteDraft={deleteDraft}
          onStartNewDraft={() => {
            setErrors({});
            startNewDraft();
            setIsEditingForm(true);
          }}
        />
      </SimpleLayout>
    );
  }

  return <SimpleLayout>
      <div className="max-w-2xl mx-auto">
        <Button
          variant="ghost"
          onClick={() => (drafts.length > 0 ? setIsEditingForm(false) : navigate('/'))}
          className="mb-6"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          {drafts.length > 0 ? 'Kembali ke Draft' : 'Kembali ke Dashboard'}
        </Button>

        <div className="bg-card border border-border rounded-2xl p-6 md:p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-3 rounded-xl bg-primary/10">
              <Crown className="w-6 h-6 text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold text-card-foreground">Pengajuan Proyek (Admin)</h1>
                <Badge variant="secondary" className="text-xs">Super Admin</Badge>
              </div>
              <p className="text-muted-foreground">Catat usulan proyek atas nama unit untuk evaluasi Tier 2</p>
            </div>
          </div>

          <div className="bg-warning/10 border border-warning/30 rounded-lg p-4 mb-6">
            <p className="text-sm text-secondary-foreground">
              <strong>Catatan:</strong> <strong>Buat &amp; Evaluasi</strong> menyimpan usulan sebagai <strong>Menunggu Evaluasi</strong> (scoring K1-K7, pemeriksaan gate, keputusan formal). <strong>Buat</strong> langsung menerbitkan proyek ke portofolio tanpa evaluasi Tier 2.
            </p>
          </div>

          <form onSubmit={e => handleSubmit(e)} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="requester_name" className="text-base">Nama Pemohon *</Label>
              <Input id="requester_name" placeholder="Nama user yang meminta proyek ini" value={formData.requester_name} onChange={e => setFormData(prev => ({
              ...prev,
              requester_name: e.target.value
            }))} className={`h-12 text-base ${errors.requester_name ? 'border-destructive' : ''}`} />
              {errors.requester_name && <p className="text-sm text-destructive">{errors.requester_name}</p>}
              <p className="text-xs text-muted-foreground">Masukkan nama user yang meminta pengajuan proyek di luar platform</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="pic" className="text-base">PIC (Person In Charge) *</Label>
              <Select value={formData.pic} onValueChange={value => setFormData(prev => ({
              ...prev,
              pic: value
            }))}>
                <SelectTrigger className={`h-12 text-base ${errors.pic ? 'border-destructive' : ''}`}>
                  <SelectValue placeholder="Pilih PIC" />
                </SelectTrigger>
                <SelectContent>
                  {picOptions.map(opt => <SelectItem key={opt.name} value={opt.name}>{opt.name}</SelectItem>)}
                </SelectContent>
              </Select>
              {errors.pic && <p className="text-sm text-destructive">{errors.pic}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="master_proyek" className="text-base">Kategori Proyek *</Label>
              <Select value={formData.master_proyek_id} onValueChange={value => setFormData(prev => ({
              ...prev,
              master_proyek_id: value
            }))}>
                <SelectTrigger className={`h-12 text-base ${errors.master_proyek_id ? 'border-destructive' : ''}`}>
                  <SelectValue placeholder="Pilih kategori proyek" />
                </SelectTrigger>
                <SelectContent>
                  {masterProyek.map(mp => <SelectItem key={mp.id} value={mp.id}>
                      <div className="flex flex-col items-start text-left">
                        <span className="font-medium">{mp.name}</span>
                        {mp.description && <span className="text-xs text-muted-foreground">{mp.description}</span>}
                      </div>
                    </SelectItem>)}
                </SelectContent>
              </Select>
              {errors.master_proyek_id && <p className="text-sm text-destructive">{errors.master_proyek_id}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="title" className="text-base">Judul Proyek *</Label>
              <Input id="title" placeholder="Contoh: Digitalisasi Proses Recruitment" value={formData.title} onChange={e => setFormData(prev => ({
              ...prev,
              title: e.target.value
            }))} maxLength={200} className={`h-12 text-base ${errors.title ? 'border-destructive' : ''}`} />
              {errors.title && <p className="text-sm text-destructive">{errors.title}</p>}
              <p className="text-xs text-muted-foreground">{formData.title.length}/200 karakter</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="unit" className="text-base">Unit/Divisi *</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
              <SearchableSelect
                value={formData.unit}
                onValueChange={value => setFormData(prev => ({ ...prev, unit: value }))}
                placeholder="Pilih unit/divisi pemohon"
                searchPlaceholder="Cari unit/divisi..."
                triggerClassName="h-12 text-base sm:flex-1 focus:ring-0 focus:ring-offset-0"
                options={unitKerja.map(unit => ({ value: unit.name, label: unit.name }))}
              />
              <Button type="button" variant="outline" className="h-12 gap-2" onClick={() => setUnitDialogOpen(true)}><Plus className="w-4 h-4" />Tambah Unit/Divisi</Button>
              </div>
              {unitKerja.length === 0 && <p className="text-xs text-muted-foreground">
                  Belum ada unit/divisi. Tambahkan lewat menu Master Unit Kerja.
                </p>}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="start_date" className="text-base">Tanggal Mulai *</Label>
                <Input id="start_date" type="date" value={formData.start_date} onChange={e => setFormData(prev => ({
                ...prev,
                start_date: e.target.value
              }))} className={`h-12 text-base ${errors.start_date ? 'border-destructive' : ''}`} />
                {errors.start_date && <p className="text-sm text-destructive">{errors.start_date}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="end_date" className="text-base">Tanggal Selesai *</Label>
                <Input id="end_date" type="date" value={formData.end_date} onChange={e => setFormData(prev => ({
                ...prev,
                end_date: e.target.value
              }))} className={`h-12 text-base ${errors.end_date ? 'border-destructive' : ''}`} />
                {errors.end_date && <p className="text-sm text-destructive">{errors.end_date}</p>}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="description" className="text-base">Deskripsi & Latar Belakang *</Label>
              <Textarea id="description" placeholder="Jelaskan tujuan, ruang lingkup, dan latar belakang masalah yang melatarbelakangi proyek ini..." rows={6} value={formData.description} onChange={e => setFormData(prev => ({
              ...prev,
              description: e.target.value
            }))} maxLength={5000} className={`text-base ${errors.description ? 'border-destructive' : ''}`} />
              {errors.description && <p className="text-sm text-destructive">{errors.description}</p>}
              <p className="text-xs text-muted-foreground">{formData.description.length}/5000 karakter</p>
            </div>

            <div className="flex flex-col gap-3 pt-4 sm:flex-row">
              <Button type="button" onClick={e => handleSubmit(e, true)} disabled={isSubmitting || isSavingDraft} className="h-12 sm:flex-1">
                Buat
              </Button>
              <Button type="submit" className="h-12 sm:flex-1" disabled={isSubmitting || isSavingDraft}>
                {isSubmitting ? 'Menyimpan...' : 'Buat & Evaluasi'}
              </Button>
              <Button type="button" variant="outline" onClick={handleSaveDraft} disabled={isSubmitting || isSavingDraft} className="h-12">
                {isSavingDraft ? 'Menyimpan Draft...' : activeDraftId ? 'Perbarui Draft' : 'Simpan Draft'}
              </Button>
              <Button type="button" variant="outline" onClick={() => (drafts.length > 0 ? setIsEditingForm(false) : navigate('/'))} className="h-12">
                Batal
              </Button>
            </div>
          </form>
        </div>
      </div>
      <Dialog open={unitDialogOpen} onOpenChange={setUnitDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Tambah Unit/Divisi</DialogTitle></DialogHeader>
          <div className="space-y-2"><Label htmlFor="new-unit-name">Nama Unit/Divisi</Label><Input id="new-unit-name" value={newUnitName} onChange={e => setNewUnitName(e.target.value)} maxLength={100} /></div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setUnitDialogOpen(false)}>Batal</Button>
            <Button type="button" disabled={!newUnitName.trim() || isAddingUnit} onClick={async () => {
              setIsAddingUnit(true);
              const { error } = await supabase.from('unit_kerja').insert({ name: newUnitName.trim() });
              setIsAddingUnit(false);
              if (error) { toast({ title: 'Gagal menambah unit/divisi', description: error.message.includes('duplicate') ? 'Nama unit/divisi sudah ada.' : error.message, variant: 'destructive' }); return; }
              setFormData(prev => ({ ...prev, unit: newUnitName.trim() }));
              setNewUnitName(''); setUnitDialogOpen(false);
              toast({ title: 'Berhasil', description: 'Unit/divisi ditambahkan.' });
              window.location.reload();
            }}>{isAddingUnit ? 'Menyimpan...' : 'Simpan'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SimpleLayout>;
}
