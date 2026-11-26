import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useSidebar } from '@/hooks/useSidebar';
import { Sidebar } from '@/components/Sidebar';
import { Header } from '@/components/Header';
import { LoginModal } from '@/components/LoginModal';
import { RegisterModal } from '@/components/RegisterModal';
import { SpinGiftModal } from '@/components/SpinGiftModal';
import { WalletModal } from '@/components/WalletModal';
import { Footer } from '@/components/Footer';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { MobilePageHeader } from '@/components/MobilePageHeader';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, ChevronDown, Copy, ChevronRight as ChevronRightIcon, History, User, Lock, ShieldCheck, Receipt, Camera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { format } from 'date-fns';
import { useUserAvatar } from '@/hooks/useUserAvatar';
import { useUserVIP } from '@/hooks/useUserVIP';
import { useDragScroll } from '@/hooks/useDragScroll';
import { useAppMode, useWallet } from '@/contexts/AppModeContext';
import { CoinBalancePill } from '@/components/CoinBalancePill';
import { activityApi, walletApi } from '@/lib/api';
import { getSocket } from '@/lib/socket';

interface GameHistoryRow {
  id: string;
  date: string;
  gameName: string;
  amount: number;
  currency: string;
  status: 'WIN' | 'LOSS';
  type: 'sports' | 'casino';
  sport?: string;
  pick?: string;
  odds?: number;
  result?: string;
  provider?: string;
  multiplier?: string;
  roundId?: string;
}

const Profile = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    sidebarOpen,
    toggleSidebar
  } = useSidebar();
  const [signInOpen, setSignInOpen] = useState(false);
  const [signUpOpen, setSignUpOpen] = useState(false);
  const [spinGiftOpen, setSpinGiftOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [walletDefaultTab, setWalletDefaultTab] = useState<'deposit' | 'withdraw'>('deposit');
  
  const { usdBalance, btcBalance } = useWallet();
  const [activeTab, setActiveTab] = useState('game-history');
  const [currentPage, setCurrentPage] = useState(1);

  // Live push updates: the backend emits 'transaction:created' over the
  // authenticated socket the instant any bet/win/deposit/bonus/etc. is
  // recorded for this user. Bumping this tick re-runs whichever tab's fetch
  // effect is active, so Game History / Transactions update without a
  // manual refresh or tab switch.
  const [liveUpdateTick, setLiveUpdateTick] = useState(0);
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const handler = () => setLiveUpdateTick(t => t + 1);
    socket.on('transaction:created', handler);
    return () => { socket.off('transaction:created', handler); };
  }, []);
  const [expandedRows, setExpandedRows] = useState<number[]>([]);
  const [expandAll, setExpandAll] = useState(false);
  const [dateFilter, setDateFilter] = useState('7days');
  const [fromDate, setFromDate] = useState<Date>(() => {
    const date = new Date();
    date.setDate(date.getDate() - 7);
    return date;
  });
  const [toDate, setToDate] = useState<Date>(new Date());
  const [tempFromDate, setTempFromDate] = useState<Date | undefined>(undefined);
  const [tempToDate, setTempToDate] = useState<Date | undefined>(undefined);
  const [fromCalendarOpen, setFromCalendarOpen] = useState(false);
  const [dateOfBirth, setDateOfBirth] = useState<Date | undefined>(undefined);
  const [dobCalendarOpenMobile, setDobCalendarOpenMobile] = useState(false);
  const [dobCalendarOpenDesktop, setDobCalendarOpenDesktop] = useState(false);
  const [toCalendarOpen, setToCalendarOpen] = useState(false);
  const [txFromDate, setTxFromDate] = useState<Date>(() => {
    const date = new Date();
    date.setMonth(date.getMonth() - 1);
    return date;
  });
  const [txToDate, setTxToDate] = useState<Date>(new Date());
  const [txFromCalendarOpen, setTxFromCalendarOpen] = useState(false);
  const [txToCalendarOpen, setTxToCalendarOpen] = useState(false);
  const {
    avatar: currentAvatar,
    updateAvatar
  } = useUserAvatar();

  const mobileTabsDrag = useDragScroll<HTMLDivElement>();
  const mobileFiltersDrag = useDragScroll<HTMLDivElement>();
  const vip = useUserVIP();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const handleAvatarUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    console.log('Upload triggered', event.target.files);
    const file = event.target.files?.[0];
    if (file) {
      console.log('File selected:', file.name, file.size);
      updateAvatar(file);
    }
  };
  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  // Update dates when filter changes
  const handleFilterChange = (filter: string) => {
    setDateFilter(filter);
    const today = new Date();
    let startDate = new Date();
    switch (filter) {
      case '24hours':
        startDate.setDate(today.getDate() - 1);
        break;
      case '7days':
        startDate.setDate(today.getDate() - 7);
        break;
      case '2weeks':
        startDate.setDate(today.getDate() - 14);
        break;
      case 'month':
        startDate.setMonth(today.getMonth() - 1);
        break;
      default:
        startDate.setDate(today.getDate() - 7);
    }
    setFromDate(startDate);
    setToDate(today);
  };
  const formatDisplayDate = (date: Date) => {
    return format(date, 'dd/MM/yyyy');
  };
  // toDate/txToDate are captured once (at mount or filter-select time) and never
  // tick forward on their own — sending that frozen instant as the query's upper
  // bound would silently exclude anything played after that moment today.
  // Widen to the end of that calendar day instead.
  const endOfDay = (date: Date) => {
    const d = new Date(date);
    d.setHours(23, 59, 59, 999);
    return d;
  };
  const toggleRowExpand = (index: number) => {
    setExpandedRows(prev => prev.includes(index) ? prev.filter(i => i !== index) : [...prev, index]);
  };

  // Handle expand all toggle
  const handleExpandAllToggle = (checked: boolean) => {
    setExpandAll(checked);
    if (checked) {
      setExpandedRows(gameHistoryData.map((_, index) => index));
    } else {
      setExpandedRows([]);
    }
  };

  const [gameHistoryData, setGameHistoryData] = useState<GameHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);

  useEffect(() => {
    if (activeTab !== 'game-history') return;
    let cancelled = false;
    setHistoryLoading(true);
    activityApi.getMyGameHistory({
      page: currentPage,
      limit: 8,
      dateFrom: fromDate.toISOString(),
      dateTo: endOfDay(toDate).toISOString(),
    }).then((res: any) => {
      if (cancelled) return;
      const body = res?.data ?? res;
      const items = (body?.items || []) as any[];
      const mapped: GameHistoryRow[] = items.map((row) => ({
        id: `#${String(row.id).slice(-8).toUpperCase()}`,
        date: format(new Date(row.createdAt), 'dd/MM/yyyy'),
        gameName: row.gameName,
        amount: row.status === 'WIN' ? row.payout : row.amount,
        currency: row.currency,
        status: row.status,
        type: row.source,
        sport: row.details?.sport,
        pick: row.details?.pick,
        odds: row.details?.odds,
        result: row.details?.result,
        provider: row.source === 'casino' ? 'Neonplay Originals' : undefined,
        multiplier: row.details?.multiplier ? `x${row.details.multiplier}` : undefined,
        roundId: row.id,
      }));
      setGameHistoryData(mapped);
      setHistoryTotalPages(body?.meta?.totalPages || 1);
    }).catch((err) => {
      console.error('Failed to load game history:', err);
      if (!cancelled) setGameHistoryData([]);
    }).finally(() => {
      if (!cancelled) setHistoryLoading(false);
    });
    return () => { cancelled = true; };
  }, [activeTab, currentPage, fromDate, toDate, liveUpdateTick]);

  useEffect(() => { setCurrentPage(1); }, [fromDate, toDate]);

  interface WalletTransactionRow {
    id: string;
    date: string;
    category: string;
    type: string;
    amount: number;
    currency: string;
    status: string;
  }

  const CATEGORY_LABELS: Record<string, string> = {
    sportsbook: 'Sportsbook',
    casino_originals: 'Casino — Originals',
    casino_thirdparty: 'Casino',
    bonus: 'Bonus',
    payment: 'Payment',
    other: 'Other',
  };

  const [transactions, setTransactions] = useState<WalletTransactionRow[]>([]);
  const [txLoading, setTxLoading] = useState(false);
  const [txCurrentPage, setTxCurrentPage] = useState(1);
  const [txTotalPages, setTxTotalPages] = useState(1);
  const [txCategoryFilter, setTxCategoryFilter] = useState('');

  useEffect(() => {
    if (activeTab !== 'transactions') return;
    let cancelled = false;
    setTxLoading(true);
    walletApi.getTransactions({
      page: txCurrentPage,
      limit: 10,
      startDate: txFromDate.toISOString(),
      endDate: endOfDay(txToDate).toISOString(),
      ...(txCategoryFilter ? { category: txCategoryFilter } : {}),
    }).then((res: any) => {
      if (cancelled) return;
      const body = res?.data ?? res;
      const items = (body?.items || []) as any[];
      const mapped: WalletTransactionRow[] = items.map((tx) => ({
        id: tx.id,
        date: format(new Date(tx.createdAt), 'dd/MM/yyyy HH:mm'),
        category: tx.category,
        type: tx.type,
        amount: Number(tx.amount),
        currency: tx.currency,
        status: tx.status,
      }));
      setTransactions(mapped);
      setTxTotalPages(body?.meta?.totalPages || 1);
    }).catch((err) => {
      console.error('Failed to load transactions:', err);
      if (!cancelled) setTransactions([]);
    }).finally(() => {
      if (!cancelled) setTxLoading(false);
    });
    return () => { cancelled = true; };
  }, [activeTab, txCurrentPage, txFromDate, txToDate, txCategoryFilter, liveUpdateTick]);

  useEffect(() => { setTxCurrentPage(1); }, [txFromDate, txToDate, txCategoryFilter]);

  return <div className="min-h-screen min-h-[100dvh] bg-background">
      <Header onOpenSignIn={() => setSignInOpen(true)} onOpenSignUp={() => setSignUpOpen(true)} onToggleSidebar={toggleSidebar} />
      
      <Sidebar isOpen={sidebarOpen} onToggle={toggleSidebar} onOpenSpinGift={() => setSpinGiftOpen(true)} />
      
      {/* Main content - tablet sidebar support */}
      <div className={`transition-all duration-300 pt-14 md:pt-16 pb-20 md:pb-0 ${sidebarOpen ? 'md:ml-56' : 'md:ml-16'}`}>
        <main className="p-3 md:p-4 lg:p-6 space-y-4 md:space-y-6 overflow-x-hidden page-transition-enter max-w-full">
          
          {/* Mobile Header with Back Button */}
          <MobilePageHeader title={t('profile.title')} />

          {/* Profile Header Card - Tablet & Desktop */}
          <div className="hidden md:block bg-card rounded-xl p-4 lg:p-6 border border-border">
            <div className="flex flex-col md:flex-row items-start md:items-center gap-4">
              {/* Avatar with online indicator and upload */}
              <div className="relative flex-shrink-0">
                <img src={currentAvatar} alt={t('profile.title')} className="w-16 lg:w-20 h-16 lg:h-20 rounded-full object-cover border-2 border-border" />
                <div className="absolute bottom-1 right-1 w-5 lg:w-6 h-5 lg:h-6 bg-cyan-500 rounded-full border-2 border-card flex items-center justify-center">
                  <Camera className="w-2.5 lg:w-3 h-2.5 lg:h-3 text-white" />
                </div>
              </div>
              
              {/* User Info */}
              <div className="flex flex-col gap-2 lg:gap-3 flex-1">
                <h1 className="text-xl lg:text-2xl font-bold text-foreground">{t('profile.helloDennisCallis')}</h1>
                <div className="flex flex-wrap items-center gap-2 lg:gap-3">
                  {/* Balance Pill - Toggle Style */}
                  <CoinBalancePill size="md" />
                </div>
                
                {/* VIP Level - matching sidebar style */}
                <div className="flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-4 mt-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-foreground text-base lg:text-lg leading-tight">{vip.tierLabel}</span>
                    <span className={`px-2 py-0.5 ${vip.tierBadgeClass} text-[10px] font-semibold rounded uppercase`}>
                      {vip.tierName}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 lg:gap-3 flex-1 max-w-xs">
                    <div className="flex-1 h-2 bg-background rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-gradient-to-r from-cyan-500 to-blue-400 rounded-full relative"
                        style={{ width: `${vip.progressPercent}%` }}
                      >
                        <div className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-3 bg-cyan-400 rounded-full border-2 border-card" />
                      </div>
                    </div>
                    <span className="text-[10px] lg:text-xs text-muted-foreground whitespace-nowrap">{vip.xpToNext}{' '}{t('profile.xpTo')}{' '}<span className="text-foreground font-medium">{vip.nextLevelLabel}</span></span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Profile Header Card - Mobile */}
          <div className="md:hidden space-y-2">
            {/* User Row */}
            <div className="bg-card rounded-xl p-3 border border-border">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="relative">
                    <img src={currentAvatar} alt={t('profile.title')} className="w-10 h-10 rounded-full object-cover" />
                    <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-cyan-500 rounded-full border-2 border-card flex items-center justify-center">
                      <Camera className="w-2.5 h-2.5 text-white" />
                    </div>
                  </div>
                  <div className="flex flex-col">
                    <h1 className="text-sm font-bold text-foreground">{t('profile.dennisCallis')}</h1>
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <span>{t('profile.id32924801')}</span>
                      <button className="hover:text-foreground">
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
                <ChevronRightIcon className="w-4 h-4 text-muted-foreground" />
              </div>
            </div>

            {/* VIP Row */}
            <div className="bg-card rounded-xl p-3 border border-border">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold text-foreground">{vip.tierLabel}</span>
                  <span className={`px-1.5 py-0.5 ${vip.tierBadgeClass} text-[10px] font-bold rounded`}>{vip.tierName.toUpperCase()}</span>
                </div>
                <button className="flex items-center gap-0.5 text-xs text-cyan-400 hover:text-cyan-300">
                  {t('profile.vipClub')}
                  <ChevronRightIcon className="w-3 h-3" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-gradient-to-r from-cyan-500 to-blue-400 rounded-full"
                    style={{ width: `${vip.progressPercent}%` }}
                  />
                </div>
                <span className="text-[10px] text-muted-foreground">{vip.xpToNext}{' '}{t('profile.xpTo')}{' '}<span className="text-foreground font-medium">{vip.nextLevelLabel}</span></span>
              </div>
            </div>

            {/* Balance Row - Toggle Style */}
            <div className="bg-card rounded-xl p-3 border border-border">
              <CoinBalancePill size="sm" className="w-full justify-between" />
            </div>
          </div>

          {/* Tabs Section */}
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              {/* Mobile Tabs - Horizontal Scroll */}
              <div
                ref={mobileTabsDrag.ref}
                onPointerDown={mobileTabsDrag.onPointerDown}
                onPointerMove={mobileTabsDrag.onPointerMove}
                onPointerUp={mobileTabsDrag.onPointerUp}
                onPointerCancel={mobileTabsDrag.onPointerCancel}
                onClickCapture={mobileTabsDrag.onClickCapture}
                onWheel={mobileTabsDrag.onWheel}
                className="md:hidden w-full overflow-x-auto scrollbar-hide"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
                <TabsList className="bg-card border border-border rounded-full h-auto p-1 inline-flex gap-0 min-w-max">
                  <TabsTrigger value="game-history" className="border border-transparent data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:border-cyan-500/50 data-[state=inactive]:text-muted-foreground px-4 py-2.5 text-xs rounded-full whitespace-nowrap flex items-center gap-1.5 transition-all flex-shrink-0">
                    <History className="w-3.5 h-3.5" />
                    {t('profile.gameHistory')}
                  </TabsTrigger>
                  <TabsTrigger value="user-profile" className="border border-transparent data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:border-cyan-500/50 data-[state=inactive]:text-muted-foreground px-4 py-2.5 text-xs rounded-full whitespace-nowrap flex items-center gap-1.5 transition-all flex-shrink-0">
                    <User className="w-3.5 h-3.5" />
                    {t('profile.userProfile')}
                  </TabsTrigger>
                  <TabsTrigger value="password" className="border border-transparent data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:border-cyan-500/50 data-[state=inactive]:text-muted-foreground px-4 py-2.5 text-xs rounded-full whitespace-nowrap flex items-center gap-1.5 transition-all flex-shrink-0">
                    <Lock className="w-3.5 h-3.5" />
                    {t('profile.password')}
                  </TabsTrigger>
                  <TabsTrigger value="kyc" className="border border-transparent data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:border-cyan-500/50 data-[state=inactive]:text-muted-foreground px-4 py-2.5 text-xs rounded-full whitespace-nowrap flex items-center gap-1.5 transition-all flex-shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    KYC
                  </TabsTrigger>
                  <TabsTrigger value="transactions" className="border border-transparent data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:border-cyan-500/50 data-[state=inactive]:text-muted-foreground px-4 py-2.5 text-xs rounded-full whitespace-nowrap flex items-center gap-1.5 transition-all flex-shrink-0">
                    <Receipt className="w-3.5 h-3.5" />
                    {t('profile.transactions')}
                  </TabsTrigger>
                </TabsList>
              </div>

              {/* Desktop Tabs */}
              <TabsList className="hidden md:flex bg-card border border-border h-auto p-1 w-fit">
                <TabsTrigger value="game-history" className="data-[state=active]:bg-muted data-[state=active]:text-foreground px-4 py-2 text-sm">
                  {t('profile.gameHistory')}
                </TabsTrigger>
                <TabsTrigger value="user-profile" className="data-[state=active]:bg-muted data-[state=active]:text-foreground px-4 py-2 text-sm">
                  {t('profile.userProfile')}
                </TabsTrigger>
                <TabsTrigger value="password" className="data-[state=active]:bg-muted data-[state=active]:text-foreground px-4 py-2 text-sm">
                  {t('profile.password')}
                </TabsTrigger>
                <TabsTrigger value="kyc" className="data-[state=active]:bg-muted data-[state=active]:text-foreground px-4 py-2 text-sm">
                  KYC
                </TabsTrigger>
                <TabsTrigger value="transactions" className="data-[state=active]:bg-muted data-[state=active]:text-foreground px-4 py-2 text-sm">
                  {t('profile.transactions')}
                </TabsTrigger>
              </TabsList>

              {/* Filters - only show on game history tab */}
              {activeTab === 'game-history' && (
                <div
                  ref={mobileFiltersDrag.ref}
                  onPointerDown={mobileFiltersDrag.onPointerDown}
                  onPointerMove={mobileFiltersDrag.onPointerMove}
                  onPointerUp={mobileFiltersDrag.onPointerUp}
                  onPointerCancel={mobileFiltersDrag.onPointerCancel}
                  onClickCapture={mobileFiltersDrag.onClickCapture}
                  onWheel={mobileFiltersDrag.onWheel}
                  className="w-full overflow-x-auto scrollbar-hide md:overflow-visible"
                  style={{ WebkitOverflowScrolling: 'touch' }}
                >
                  <div className="flex items-center gap-2 md:gap-3 min-w-max">
                    {/* Date From */}
                    <Popover open={fromCalendarOpen} onOpenChange={open => {
                      setFromCalendarOpen(open);
                      if (open) setTempFromDate(fromDate);
                    }}>
                      <PopoverTrigger asChild>
                        <button className="flex items-center gap-1.5 md:gap-2 bg-card border border-border rounded-xl px-3 md:px-3 h-9 md:h-10 hover:bg-muted/50 transition-colors cursor-pointer flex-shrink-0">
                          <span className="text-xs md:text-sm text-foreground whitespace-nowrap">{formatDisplayDate(fromDate)}</span>
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0 z-[100]" align="start">
                        <Calendar mode="single" selected={tempFromDate} onSelect={setTempFromDate} initialFocus className="pointer-events-auto" />
                        <div className="flex gap-2 p-3 border-t border-border">
                          <Button variant="outline" size="sm" className="flex-1" onClick={() => setFromCalendarOpen(false)}>
                            {t('profile.cancel')}
                          </Button>
                          <Button size="sm" className="flex-1 bg-cyan-500 hover:bg-cyan-600 text-white" onClick={() => {
                            if (tempFromDate) setFromDate(tempFromDate);
                            setFromCalendarOpen(false);
                          }}>
                            {t('profile.confirm')}
                          </Button>
                        </div>
                      </PopoverContent>
                    </Popover>
                    
                    {/* Date To */}
                    <Popover open={toCalendarOpen} onOpenChange={open => {
                      setToCalendarOpen(open);
                      if (open) setTempToDate(toDate);
                    }}>
                      <PopoverTrigger asChild>
                        <button className="flex items-center gap-1.5 md:gap-2 bg-card border border-border rounded-xl px-3 md:px-3 h-9 md:h-10 hover:bg-muted/50 transition-colors cursor-pointer flex-shrink-0">
                          <span className="text-xs md:text-sm text-foreground whitespace-nowrap">{formatDisplayDate(toDate)}</span>
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0 z-[100]" align="start">
                        <Calendar mode="single" selected={tempToDate} onSelect={setTempToDate} initialFocus className="pointer-events-auto" />
                        <div className="flex gap-2 p-3 border-t border-border">
                          <Button variant="outline" size="sm" className="flex-1" onClick={() => setToCalendarOpen(false)}>
                            {t('profile.cancel')}
                          </Button>
                          <Button size="sm" className="flex-1 bg-cyan-500 hover:bg-cyan-600 text-white" onClick={() => {
                            if (tempToDate) setToDate(tempToDate);
                            setToCalendarOpen(false);
                          }}>
                            {t('profile.confirm')}
                          </Button>
                        </div>
                      </PopoverContent>
                    </Popover>
                    
                    {/* Period Filter */}
                    <Select value={dateFilter} onValueChange={handleFilterChange}>
                      <SelectTrigger className="w-auto bg-card border-border rounded-xl h-9 md:h-10 px-3 text-xs md:text-sm flex-shrink-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="24hours">{t('profile.filter24h')}</SelectItem>
                        <SelectItem value="7days">{t('profile.filter7d')}</SelectItem>
                        <SelectItem value="2weeks">{t('profile.filter2w')}</SelectItem>
                        <SelectItem value="month">{t('profile.filterMonth')}</SelectItem>
                      </SelectContent>
                    </Select>

                    {/* Expand All Switch */}
                    <div 
                      className="flex items-center gap-2 bg-card border border-border rounded-xl px-3 h-9 md:h-10 flex-shrink-0"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Switch id="expand-all" checked={expandAll} onCheckedChange={handleExpandAllToggle} className="data-[state=checked]:bg-cyan-500" />
                      <Label htmlFor="expand-all" className="text-xs md:text-sm text-muted-foreground cursor-pointer whitespace-nowrap">
                        {t('profile.details')}
                      </Label>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Game History Tab Content */}
            <TabsContent value="game-history" className="mt-6">
              {historyLoading && (
                <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">{t('profile.loadingHistory')}</div>
              )}
              {!historyLoading && gameHistoryData.length === 0 && (
                <div className="flex items-center justify-center py-10 text-sm text-muted-foreground bg-card rounded-xl border border-border">
                  {t('profile.noGameHistoryInThis')}
                </div>
              )}
              {!historyLoading && gameHistoryData.length > 0 && <>
              {/* Table - Desktop */}
              <div className="hidden md:block bg-card rounded-xl border border-border overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="text-left pl-6 pr-2 py-4 text-sm font-medium text-foreground">{t('profile.gameId')}</th>
                      <th className="text-left px-4 py-4 text-sm font-medium text-foreground">{t('profile.dateTime')}</th>
                      <th className="text-left px-4 py-4 text-sm font-medium text-foreground">{t('profile.gameName')}</th>
                      <th className="text-right px-4 py-4 text-sm font-medium text-foreground">{t('common.amount')}</th>
                      <th className="text-right px-4 pr-6 py-4 text-sm font-medium text-foreground">{t('common.status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gameHistoryData
                      .map((game, index) => <>
                        <tr key={`desktop-row-${index}`} className={`cursor-pointer hover:bg-muted/20 transition-colors ${index !== gameHistoryData.length - 1 && !expandedRows.includes(index) ? 'border-b border-border/50' : ''}`} onClick={() => toggleRowExpand(index)}>
                          <td className="pl-6 pr-2 py-2 text-sm text-muted-foreground">{game.id}</td>
                          <td className="px-4 py-2 text-sm text-muted-foreground">{game.date}</td>
                          <td className="px-4 py-2 text-sm text-foreground font-medium">{game.gameName}</td>
                          <td className={`px-4 py-2 text-sm text-right font-medium ${game.status === 'WIN' ? 'text-cyan-400' : 'text-red-400'}`}>{game.currency === 'USD' ? '$' : ''}{game.amount.toLocaleString()} {game.currency !== 'USD' ? game.currency : ''}</td>
                          <td className="px-4 pr-6 py-2 text-sm text-right">
                            <div className="flex items-center justify-end gap-2">
                              <span className={`inline-flex items-center px-2.5 py-1 rounded text-xs font-medium ${game.status === 'WIN' ? 'bg-cyan-500/20 text-cyan-400' : 'bg-red-500/20 text-red-400'}`}>
                                {game.status}
                              </span>
                              <div className={`p-1 rounded-md border transition-all ${expandedRows.includes(index) ? 'bg-cyan-500/30 border-cyan-500/50' : 'bg-cyan-500/10 border-cyan-500/30 hover:bg-cyan-500/20'}`}>
                                <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${expandedRows.includes(index) ? 'rotate-180 text-cyan-400' : 'text-cyan-400'}`} />
                              </div>
                            </div>
                          </td>
                        </tr>
                        {expandedRows.includes(index) && <tr key={`desktop-details-${index}`} className={index !== gameHistoryData.length - 1 ? 'border-b border-border/50' : ''}>
                            <td colSpan={5} className="pl-6 pr-6 py-0.5 bg-muted/10">
                              <div className="flex items-center gap-6 text-xs">
                                {game.type === 'sports' ? <>
                                    <span><span className="text-muted-foreground">{t('profile.sport')}</span> <span className="text-foreground">{game.sport}</span></span>
                                    <span><span className="text-muted-foreground">{t('profile.pick')}</span> <span className="text-foreground">{game.pick}</span></span>
                                    <span><span className="text-muted-foreground">{t('profile.odds')}</span> <span className="text-foreground">{game.odds}</span></span>
                                    <span><span className="text-muted-foreground">{t('profile.result')}</span> <span className="text-foreground">{game.result}</span></span>
                                  </> : <>
                                    <span><span className="text-muted-foreground">{t('profile.provider')}</span> <span className="text-foreground">{game.provider}</span></span>
                                    <span><span className="text-muted-foreground">{t('profile.roundId')}</span> <span className="text-foreground">{game.roundId}</span></span>
                                    <span><span className="text-muted-foreground">{t('profile.multiplier')}</span> <span className="text-foreground">{game.multiplier}</span></span>
                                  </>}
                              </div>
                            </td>
                          </tr>}
                      </>)}
                  </tbody>
                </table>
              </div>

              {/* Table - Mobile */}
              <div className="md:hidden bg-card rounded-xl border border-border overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="text-left pl-3 pr-2 py-2.5 text-xs font-medium text-foreground w-[22%]">{t('profile.dateId')}</th>
                      <th className="text-left px-2 py-2.5 text-xs font-medium text-foreground w-[30%]">{t('profile.game')}</th>
                      <th className="text-right px-2 py-2.5 text-xs font-medium text-foreground w-[20%]">{t('common.amount')}</th>
                      <th className="text-right pr-3 pl-2 py-2.5 text-xs font-medium text-foreground w-[28%]">{t('common.status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gameHistoryData
                      .map((game, index) => <>
                        <tr key={index} className={`cursor-pointer hover:bg-muted/20 ${index !== gameHistoryData.length - 1 && !expandedRows.includes(index) ? 'border-b border-border/50' : ''}`} onClick={() => toggleRowExpand(index)}>
                          <td className="pl-3 pr-2 py-2">
                            <div className="text-xs text-muted-foreground leading-tight">{game.id.replace('#', '')}</div>
                            <div className="text-xs text-muted-foreground leading-tight">{game.date}</div>
                          </td>
                          <td className="px-2 py-2">
                            <span className="text-xs text-foreground font-medium">{game.gameName}</span>
                          </td>
                          <td className={`px-2 py-2 text-xs text-right font-medium ${game.status === 'WIN' ? 'text-cyan-400' : 'text-red-400'}`}>{game.currency === 'USD' ? '$' : ''}{game.amount.toLocaleString()} {game.currency !== 'USD' ? game.currency : ''}</td>
                          <td className="pr-3 pl-2 py-2 text-xs text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <span className={game.status === 'WIN' ? 'text-cyan-400 font-medium' : 'text-red-500 font-medium'}>
                                {game.status}
                              </span>
                              <div className={`p-0.5 rounded border transition-all ${expandedRows.includes(index) ? 'bg-cyan-500/30 border-cyan-500/50' : 'bg-cyan-500/10 border-cyan-500/30'}`}>
                                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${expandedRows.includes(index) ? 'rotate-180 text-cyan-400' : 'text-cyan-400'}`} />
                              </div>
                            </div>
                          </td>
                        </tr>
                        {expandedRows.includes(index) && <tr key={`${index}-details`} className={index !== gameHistoryData.length - 1 ? 'border-b border-border/50' : ''}>
                            <td colSpan={4} className="px-3 py-0.5 bg-muted/10">
                              <div className="flex flex-wrap gap-x-3 text-[10px]">
                                {game.type === 'sports' ? <>
                                    <span><span className="text-muted-foreground">{t('profile.sport')}</span> <span className="text-foreground">{game.sport}</span></span>
                                    <span><span className="text-muted-foreground">{t('profile.pick')}</span> <span className="text-foreground">{game.pick}</span></span>
                                    <span><span className="text-muted-foreground">{t('profile.odds')}</span> <span className="text-foreground">{game.odds}</span></span>
                                    <span><span className="text-muted-foreground">{t('profile.result')}</span> <span className="text-foreground">{game.result}</span></span>
                                  </> : <>
                                    <span><span className="text-muted-foreground">{t('profile.provider')}</span> <span className="text-foreground">{game.provider}</span></span>
                                    <span><span className="text-muted-foreground">{t('profile.round')}</span> <span className="text-foreground">{game.roundId}</span></span>
                                    <span><span className="text-muted-foreground">{t('profile.multi')}</span> <span className="text-foreground">{game.multiplier}</span></span>
                                  </>}
                              </div>
                            </td>
                          </tr>}
                      </>)}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {historyTotalPages > 1 && (
                <div className="flex items-center justify-center gap-2 mt-6">
                  <button className="w-8 h-8 flex items-center justify-center rounded-lg bg-card border border-border text-muted-foreground hover:bg-cyan-500/10 hover:border-cyan-500/50 transition-colors" onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}>
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  {Array.from({ length: historyTotalPages }, (_, i) => i + 1).map(page => (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={`w-8 h-8 flex items-center justify-center rounded-lg text-sm font-medium transition-all ${
                        currentPage === page
                          ? 'bg-gradient-to-br from-cyan-500 to-blue-500 text-white'
                          : 'bg-card border border-border text-muted-foreground hover:text-foreground hover:border-cyan-500/50'
                      }`}
                    >
                      {page}
                    </button>
                  ))}

                  <button className="w-8 h-8 flex items-center justify-center rounded-lg bg-card border border-border text-muted-foreground hover:bg-cyan-500/10 hover:border-cyan-500/50 transition-colors" onClick={() => setCurrentPage(Math.min(historyTotalPages, currentPage + 1))}>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
              </>}
            </TabsContent>

            {/* User Profile Tab Content */}
            <TabsContent value="user-profile" className="mt-4 md:mt-6">
              <div className="space-y-4 md:space-y-6">
                <h2 className="text-lg font-bold text-foreground">{t('profile.title')}</h2>
                
                {/* Mobile Layout - Single Column */}
                <div className="md:hidden space-y-3">
                  <input type="text" placeholder={t('profile.firstName')} className="w-full bg-card border border-border rounded-xl px-4 py-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                  <input type="text" placeholder={t('profile.lastName')} className="w-full bg-card border border-border rounded-xl px-4 py-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                  <input type="text" placeholder={t('profile.username')} className="w-full bg-card border border-border rounded-xl px-4 py-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                  <input type="email" placeholder={t('profile.emailAddress')} className="w-full bg-card border border-border rounded-xl px-4 py-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                  
                  <div className="pt-2">
                    <label className="text-xs text-muted-foreground uppercase tracking-wider mb-2 block">{t('profile.dateOfBirth')}</label>
                    <Popover open={dobCalendarOpenMobile} onOpenChange={setDobCalendarOpenMobile}>
                      <PopoverTrigger asChild>
                        <button className="w-full bg-card border border-border rounded-xl px-4 py-3.5 text-sm text-left flex items-center justify-between focus:outline-none focus:border-primary">
                          <span className={dateOfBirth ? "text-foreground" : "text-muted-foreground"}>
                            {dateOfBirth ? format(dateOfBirth, "dd/MM/yyyy") : t('profile.ddMmYyyy')}
                          </span>
                          <CalendarIcon className="w-4 h-4 text-muted-foreground" />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0 z-[100]" align="start" sideOffset={4}>
                        <Calendar mode="single" selected={dateOfBirth} onSelect={date => {
                        setDateOfBirth(date);
                        setDobCalendarOpenMobile(false);
                      }} disabled={date => date > new Date() || date < new Date("1900-01-01")} initialFocus />
                      </PopoverContent>
                    </Popover>
                  </div>
                  
                  <Select>
                    <SelectTrigger className="w-full bg-card border-border rounded-xl h-12">
                      <SelectValue placeholder={t('profile.gender')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="male">{t('profile.male')}</SelectItem>
                      <SelectItem value="female">{t('profile.female')}</SelectItem>
                      <SelectItem value="other">{t('profile.other')}</SelectItem>
                    </SelectContent>
                  </Select>
                  
                  <div className="pt-2">
                    <label className="text-xs text-muted-foreground uppercase tracking-wider mb-2 block">{t('profile.contactNumber')}</label>
                    <div className="flex items-center gap-2">
                      <Select defaultValue="+91">
                        <SelectTrigger className="w-20 bg-card border-border rounded-xl h-12">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="+91">+91</SelectItem>
                          <SelectItem value="+1">+1</SelectItem>
                          <SelectItem value="+44">+44</SelectItem>
                          <SelectItem value="+972">+972</SelectItem>
                        </SelectContent>
                      </Select>
                      <input type="tel" placeholder={t('profile.phoneNumber')} className="flex-1 bg-card border border-border rounded-xl px-4 py-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                    </div>
                  </div>
                  
                  <input type="text" placeholder={t('profile.addressLine1')} className="w-full bg-card border border-border rounded-xl px-4 py-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                  
                  <Select>
                    <SelectTrigger className="w-full bg-card border-border rounded-xl h-12">
                      <SelectValue placeholder={t('profile.state')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ca">{t('profile.california')}</SelectItem>
                      <SelectItem value="ny">{t('profile.newYork')}</SelectItem>
                      <SelectItem value="tx">{t('profile.texas')}</SelectItem>
                    </SelectContent>
                  </Select>
                  
                  <Select>
                    <SelectTrigger className="w-full bg-card border-border rounded-xl h-12">
                      <SelectValue placeholder={t('profile.city')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="la">{t('profile.losAngeles')}</SelectItem>
                      <SelectItem value="sf">{t('profile.sanFrancisco')}</SelectItem>
                      <SelectItem value="sd">{t('profile.sanDiego')}</SelectItem>
                    </SelectContent>
                  </Select>
                  
                  <input type="text" placeholder={t('profile.zipCode')} className="w-full bg-card border border-border rounded-xl px-4 py-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                  
                  {/* Mobile Buttons */}
                  <div className="flex flex-col gap-3 pt-4">
                    <Button className="w-full h-12 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-400 hover:from-cyan-600 hover:to-blue-500 text-black font-bold text-base">
                      {t('profile.saveAndContinue')}
                    </Button>
                    <Button variant="outline" className="w-full h-12 rounded-xl border-border text-foreground font-medium text-base">
                      {t('profile.cancel')}
                    </Button>
                  </div>
                </div>
                
                {/* Tablet & Desktop Layout - Responsive Grid */}
                <div className="hidden md:block space-y-4 lg:space-y-6">
                  {/* Row 1 - 2 cols on tablet, 4 cols on desktop */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
                    <div className="space-y-2">
                      <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.firstName')}</label>
                      <input type="text" placeholder={t('profile.enterFirstName')} className="w-full bg-card border border-border rounded-lg px-3 lg:px-4 py-2.5 lg:py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.lastName')}</label>
                      <input type="text" placeholder={t('profile.enterLastName')} className="w-full bg-card border border-border rounded-lg px-3 lg:px-4 py-2.5 lg:py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.username')}</label>
                      <input type="text" placeholder={t('profile.enterUsername')} className="w-full bg-card border border-border rounded-lg px-3 lg:px-4 py-2.5 lg:py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.emailAddress')}</label>
                      <input type="email" placeholder={t('profile.enterMailAddress')} className="w-full bg-card border border-border rounded-lg px-3 lg:px-4 py-2.5 lg:py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                    </div>
                  </div>

                  {/* Row 2 - 2 cols on tablet, 4 cols on desktop */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
                    <div className="space-y-2">
                      <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.dateOfBirth')}</label>
                      <Popover open={dobCalendarOpenDesktop} onOpenChange={setDobCalendarOpenDesktop}>
                        <PopoverTrigger asChild>
                          <button className="w-full bg-card border border-border rounded-lg px-3 lg:px-4 py-2.5 lg:py-3 text-sm text-left flex items-center justify-between focus:outline-none focus:border-primary h-10 lg:h-11">
                            <span className={dateOfBirth ? "text-foreground" : "text-muted-foreground"}>
                              {dateOfBirth ? format(dateOfBirth, "dd/MM/yyyy") : t('profile.ddMmYyyy')}
                            </span>
                            <CalendarIcon className="w-4 h-4 text-muted-foreground" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0 z-[100]" align="start" sideOffset={4}>
                          <Calendar mode="single" selected={dateOfBirth} onSelect={date => {
                          setDateOfBirth(date);
                          setDobCalendarOpenDesktop(false);
                        }} disabled={date => date > new Date() || date < new Date("1900-01-01")} initialFocus />
                        </PopoverContent>
                      </Popover>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.gender')}</label>
                      <Select>
                        <SelectTrigger className="w-full bg-card border-border h-10 lg:h-11">
                          <SelectValue placeholder={t('profile.select')} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="male">{t('profile.male')}</SelectItem>
                          <SelectItem value="female">{t('profile.female')}</SelectItem>
                          <SelectItem value="other">{t('profile.other')}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.addressLine1')}</label>
                      <input type="text" placeholder={t('profile.addressLine1')} className="w-full bg-card border border-border rounded-lg px-3 lg:px-4 py-2.5 lg:py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.addressLine2')}</label>
                      <Select>
                        <SelectTrigger className="w-full bg-card border-border h-10 lg:h-11">
                          <SelectValue placeholder={t('profile.select')} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="apt">{t('profile.apartment')}</SelectItem>
                          <SelectItem value="suite">{t('profile.suite')}</SelectItem>
                          <SelectItem value="floor">{t('profile.floor')}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Row 3 - 2 cols on tablet, 4 cols on desktop */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
                    <div className="space-y-2">
                      <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.contactNumber')}</label>
                      <input type="text" placeholder="+91" className="w-full bg-card border border-border rounded-lg px-3 lg:px-4 py-2.5 lg:py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.state')}</label>
                      <Select>
                        <SelectTrigger className="w-full bg-card border-border h-10 lg:h-11">
                          <SelectValue placeholder={t('profile.select')} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ca">{t('profile.california')}</SelectItem>
                          <SelectItem value="ny">{t('profile.newYork')}</SelectItem>
                          <SelectItem value="tx">{t('profile.texas')}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.city')}</label>
                      <Select>
                        <SelectTrigger className="w-full bg-card border-border h-10 lg:h-11">
                          <SelectValue placeholder={t('profile.select')} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="la">{t('profile.losAngeles')}</SelectItem>
                          <SelectItem value="sf">{t('profile.sanFrancisco')}</SelectItem>
                          <SelectItem value="sd">{t('profile.sanDiego')}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.zipCode')}</label>
                      <input type="text" placeholder={t('profile.code')} className="w-full bg-card border border-border rounded-lg px-3 lg:px-4 py-2.5 lg:py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                    </div>
                  </div>

                  {/* Desktop Buttons */}
                  <div className="flex justify-end gap-3 pt-4">
                    <Button variant="outline" className="px-6">
                      {t('profile.cancel')}
                    </Button>
                    <Button className="px-6 bg-gradient-to-r from-cyan-500 to-blue-400 hover:from-cyan-600 hover:to-blue-500 text-white font-bold">
                      {t('profile.saveAndContinue')}
                    </Button>
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* Password Tab Content */}
            <TabsContent value="password" className="mt-4 md:mt-6">
              <div className="space-y-4 md:space-y-6">
                <h2 className="text-lg font-bold text-foreground">{t('profile.passwordChange')}</h2>
                
                {/* Password fields - responsive grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:gap-4">
                  <div className="space-y-2">
                    <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.oldPassword')}</label>
                    <input type="password" placeholder={t('profile.enterOldPassword')} className="w-full bg-card border border-border rounded-lg px-3 lg:px-4 py-2.5 lg:py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                  </div>
                </div>

                {/* New Password & Confirm Password */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:gap-4">
                  <div className="space-y-2">
                    <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.newPassword')}</label>
                    <input type="password" placeholder={t('profile.enterNewPassword')} className="w-full bg-card border border-border rounded-lg px-3 lg:px-4 py-2.5 lg:py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-muted-foreground uppercase tracking-wider">{t('profile.confirmPassword')}</label>
                    <input type="password" placeholder={t('profile.enterConfirmPassword')} className="w-full bg-card border border-border rounded-lg px-3 lg:px-4 py-2.5 lg:py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                  </div>
                </div>

                {/* Buttons - responsive */}
                <div className="flex flex-col md:flex-row md:justify-end gap-3 pt-4">
                  <Button variant="outline" className="px-6 w-full md:w-auto order-2 md:order-1">
                    {t('profile.cancel')}
                  </Button>
                  <Button className="px-6 w-full md:w-auto bg-gradient-to-r from-cyan-500 to-blue-400 hover:from-cyan-600 hover:to-blue-500 text-white font-bold order-1 md:order-2">
                    {t('profile.saveAndContinue')}
                  </Button>
                </div>
              </div>
            </TabsContent>

            {/* KYC Tab Content */}
            <TabsContent value="kyc" className="mt-6">
              <div className="bg-card rounded-xl border border-border p-6">
                <p className="text-muted-foreground">{t('profile.kycVerificationComingSoon')}</p>
              </div>
            </TabsContent>

            {/* Transactions Tab Content */}
            <TabsContent value="transactions" className="mt-6">
              <div className="space-y-6">
                {/* Filters */}
                <div className="flex justify-end items-center gap-3">
                  {/* Date From */}
                  <Popover open={txFromCalendarOpen} onOpenChange={setTxFromCalendarOpen}>
                    <PopoverTrigger asChild>
                      <button className="flex items-center gap-2 bg-card border border-border rounded-lg px-3 py-2 hover:border-primary transition-colors">
                        <span className="text-sm text-foreground">{format(txFromDate, "dd/MM/yyyy")}</span>
                        <CalendarIcon className="w-4 h-4 text-muted-foreground" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0 z-[100]" align="start" sideOffset={4}>
                      <Calendar mode="single" selected={txFromDate} onSelect={date => {
                      if (date) setTxFromDate(date);
                      setTxFromCalendarOpen(false);
                    }} disabled={date => date > txToDate} initialFocus />
                    </PopoverContent>
                  </Popover>
                  
                  {/* Date To */}
                  <Popover open={txToCalendarOpen} onOpenChange={setTxToCalendarOpen}>
                    <PopoverTrigger asChild>
                      <button className="flex items-center gap-2 bg-card border border-border rounded-lg px-3 py-2 hover:border-primary transition-colors">
                        <span className="text-sm text-foreground">{format(txToDate, "dd/MM/yyyy")}</span>
                        <CalendarIcon className="w-4 h-4 text-muted-foreground" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0 z-[100]" align="start" sideOffset={4}>
                      <Calendar mode="single" selected={txToDate} onSelect={date => {
                      if (date) setTxToDate(date);
                      setTxToCalendarOpen(false);
                    }} disabled={date => date < txFromDate || date > new Date()} initialFocus />
                    </PopoverContent>
                  </Popover>
                  
                  {/* Category Filter */}
                  <Select value={txCategoryFilter || 'all'} onValueChange={(v) => setTxCategoryFilter(v === 'all' ? '' : v)}>
                    <SelectTrigger className="w-[180px] bg-card border-border">
                      <SelectValue placeholder={t('profile.allCategories')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t('profile.allCategories')}</SelectItem>
                      {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                        <SelectItem key={key} value={key}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Table */}
                <div className="bg-card rounded-xl border border-border overflow-hidden">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-border bg-muted/30">
                        <th className="text-left px-6 py-4 text-sm font-medium text-foreground">{t('profile.transactionId')}</th>
                        <th className="text-left px-6 py-4 text-sm font-medium text-foreground">{t('profile.dateTime')}</th>
                        <th className="text-center px-6 py-4 text-sm font-medium text-foreground">{t('profile.category')}</th>
                        <th className="text-center px-6 py-4 text-sm font-medium text-foreground">{t('common.status')}</th>
                        <th className="text-center px-6 py-4 text-sm font-medium text-foreground">{t('common.amount')}</th>
                        <th className="text-center px-6 py-4 text-sm font-medium text-foreground">{t('profile.method')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {txLoading && (
                        <tr><td colSpan={6} className="text-center py-8 text-sm text-muted-foreground">{t('profile.loading')}</td></tr>
                      )}
                      {!txLoading && transactions.length === 0 && (
                        <tr><td colSpan={6} className="text-center py-8 text-sm text-muted-foreground">{t('profile.noTransactionsInThisDate')}</td></tr>
                      )}
                      {!txLoading && transactions.map((tx) => (
                        <tr key={tx.id} className="border-b border-border/50 last:border-b-0">
                          <td className="px-6 py-3 text-sm text-muted-foreground">#{tx.id.slice(-8).toUpperCase()}</td>
                          <td className="px-6 py-3 text-sm text-muted-foreground">{tx.date}</td>
                          <td className="px-6 py-3 text-sm text-center">
                            <span className="inline-flex items-center px-2.5 py-1 rounded text-xs font-medium bg-cyan-500/10 text-cyan-400">
                              {CATEGORY_LABELS[tx.category] || tx.category}
                            </span>
                          </td>
                          <td className="px-6 py-3 text-sm text-center capitalize">{tx.status}</td>
                          <td className={`px-6 py-3 text-sm text-center font-medium ${tx.amount >= 0 ? 'text-cyan-400' : 'text-red-400'}`}>
                            {tx.amount >= 0 ? '+' : ''}{tx.amount.toLocaleString()} {tx.currency}
                          </td>
                          <td className="px-6 py-3 text-sm text-center capitalize">{tx.type.replace('_', ' ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                {txTotalPages > 1 && (
                  <div className="flex items-center justify-center gap-2 mt-6">
                    <button
                      className="w-8 h-8 flex items-center justify-center rounded-lg bg-card border border-border text-muted-foreground hover:bg-[#2a2a2a] transition-colors"
                      onClick={() => setTxCurrentPage(p => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    {Array.from({ length: txTotalPages }, (_, i) => i + 1).map(page => (
                      <button
                        key={page}
                        onClick={() => setTxCurrentPage(page)}
                        className={`w-8 h-8 flex items-center justify-center rounded-lg text-sm font-medium transition-all ${
                          page === txCurrentPage
                            ? 'bg-gradient-to-br from-cyan-500 to-blue-500 text-white'
                            : 'bg-card border border-border text-muted-foreground hover:text-foreground hover:border-foreground/50'
                        }`}
                      >
                        {page}
                      </button>
                    ))}

                    <button
                      className="w-8 h-8 flex items-center justify-center rounded-lg bg-card border border-border text-muted-foreground hover:bg-[#2a2a2a] transition-colors"
                      onClick={() => setTxCurrentPage(p => Math.min(txTotalPages, p + 1))}
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

              </div>
            </TabsContent>
          </Tabs>
          <Footer />
        </main>
      </div>

      <LoginModal
        isOpen={signInOpen}
        onClose={() => setSignInOpen(false)}
        onSwitchToRegister={() => { setSignInOpen(false); setSignUpOpen(true); }}
      />
      <RegisterModal
        isOpen={signUpOpen}
        onClose={() => setSignUpOpen(false)}
        onSwitchToLogin={() => { setSignUpOpen(false); setSignInOpen(true); }}
      />
      
      <SpinGiftModal isOpen={spinGiftOpen} onClose={() => setSpinGiftOpen(false)} />
      
      <WalletModal 
        isOpen={walletOpen} 
        onClose={() => setWalletOpen(false)} 
        defaultTab={walletDefaultTab}
      />
      
      
      <MobileBottomNav onMenuClick={toggleSidebar} />
    </div>;
};
export default Profile;