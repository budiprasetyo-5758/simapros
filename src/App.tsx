import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import SubmitProject from "./pages/SubmitProject";
import EditProject from "./pages/EditProject";
import ApprovalQueue from "./pages/ApprovalQueue";
import MasterQueue from "./pages/MasterQueue";
import ManageProjects from "./pages/ManageProjects";
import ProjectDetail from "./pages/ProjectDetail";
import GanttFullscreen from "./pages/GanttFullscreen";
import UserManagement from "./pages/UserManagement";
import UserProfile from "./pages/UserProfile";
import EditProfile from "./pages/EditProfile";
import EditRequestsQueue from "./pages/EditRequestsQueue";
import AdminSubmitProject from "./pages/AdminSubmitProject";
import ManualWeeklyReport from "./pages/ManualWeeklyReport";
import NotificationSettings from "./pages/NotificationSettings";
import MasterKategoriProyek from "./pages/MasterKategoriProyek";
import MasterUnitKerja from "./pages/MasterUnitKerja";
import MasterPIC from "./pages/MasterPIC";
import UnitKerjaRequests from "./pages/UnitKerjaRequests";
import VerificationPending from "./pages/VerificationPending";
import AuthConfirm from "./pages/AuthConfirm";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Timeline from "./pages/Timeline";
import FollowUp from "./pages/FollowUp";
import FollowUpCategory from "./pages/FollowUpCategory";
import PublicMonitoring from "./pages/PublicMonitoring";
import PublicMonitoringProject from "./pages/PublicMonitoringProject";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <AuthProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/verification-pending" element={<VerificationPending />} />
            <Route path="/auth/confirm" element={<AuthConfirm />} />
            <Route path="/submit" element={<SubmitProject />} />
            <Route path="/edit/:id" element={<EditProject />} />
            <Route path="/approval" element={<ApprovalQueue />} />
            <Route path="/master-queue" element={<MasterQueue />} />
            <Route path="/manage" element={<ManageProjects />} />
            <Route path="/project/:id" element={<ProjectDetail />} />
            <Route path="/project/:id/gantt" element={<GanttFullscreen />} />
            <Route path="/users" element={<UserManagement />} />
            <Route path="/users/:id" element={<UserProfile />} />
            <Route path="/profile" element={<EditProfile />} />
            <Route path="/edit-requests" element={<EditRequestsQueue />} />
            <Route path="/admin-submit" element={<AdminSubmitProject />} />
            <Route path="/weekly-report" element={<ManualWeeklyReport />} />
            <Route path="/notification-settings" element={<NotificationSettings />} />
            <Route path="/master-kategori" element={<MasterKategoriProyek />} />
            <Route path="/master-unit-kerja" element={<MasterUnitKerja />} />
            <Route path="/master-pic" element={<MasterPIC />} />
            <Route path="/unit-kerja-requests" element={<UnitKerjaRequests />} />
            <Route path="/timeline" element={<Timeline />} />
            <Route path="/follow-up" element={<FollowUp />} />
            <Route path="/follow-up/:category" element={<FollowUpCategory />} />
            <Route path="/monitor/:token" element={<PublicMonitoring />} />
            <Route path="/monitor/:token/project/:projectId" element={<PublicMonitoringProject />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
