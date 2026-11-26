import { useTranslation } from 'react-i18next';
import { useState } from "react";
import { useSidebar } from '@/hooks/useSidebar';
import { useUserAvatar } from '@/hooks/useUserAvatar';
import { Header } from "@/components/Header";
import { Sidebar } from "@/components/Sidebar";
import { Footer } from "@/components/Footer";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { MobilePageHeader } from "@/components/MobilePageHeader";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Copy, Check, Users, Trophy, Gift, Award, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import coinsImage from "@/assets/coins.png";
import crownImage from "@/assets/crown.png";
import treasureChestImage from "@/assets/treasure-chest.png";
import referHeroImage from "@/assets/refer-hero.png";
import referGenerateLinkImage from "@/assets/refer-generate-link.png";
import trophyAwardImage from "@/assets/trophy-award.png";
import vipBadgeImage from "@/assets/vip-badge.png";
import megaphoneImage from "@/assets/megaphone.png";
import coinBagImage from "@/assets/coin-bag.png";
import referBannerBg from "@/assets/refer-banner-bg.jpg";
import referEarnRewardsImage from "@/assets/refer-earn-rewards.png";

const ReferFriend = () => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const { sidebarOpen, toggleSidebar } = useSidebar();
  const { avatar: userAvatar } = useUserAvatar();
  const referralLink = "www.neonplay.io/referral/625372";

  const handleCopy = () => {
    navigator.clipboard.writeText(referralLink);
    setCopied(true);
    toast.success("הקישור הועתק!");
    setTimeout(() => setCopied(false), 2000);
  };

  const benefits = [
    {
      icon: Users,
      title: t('referFriend.referFriends'),
      description: t('referFriend.inviteFriendsAndEarnBonuses'),
      image: megaphoneImage,
    },
    {
      icon: Award,
      title: t('referFriend.levelUp'),
      description: t('referFriend.unlockVipPerksAndGet'),
      image: vipBadgeImage,
    },
    {
      icon: Trophy,
      title: t('referFriend.playMoreAndWinMore'),
      description: t('referFriend.beOnTopOfThe'),
      image: coinBagImage,
    },
    {
      icon: Gift,
      title: t('referFriend.awards'),
      description: t('referFriend.dailyWeeklyMonthlyAndSeasonal'),
      image: trophyAwardImage,
    },
  ];

  return (
    <div className="min-h-screen min-h-[100dvh] bg-background">
      <Header 
        onOpenSignIn={() => {}}
        onOpenSignUp={() => {}}
        onToggleSidebar={toggleSidebar}
      />
      <Sidebar 
        isOpen={sidebarOpen} 
        onToggle={toggleSidebar}
        onOpenSpinGift={() => {}}
      />
      
      <div className={`transition-all duration-300 pt-14 md:pt-16 pb-20 md:pb-0 ${sidebarOpen ? 'md:ml-56' : 'md:ml-16'}`}>
        <main className="page-content page-spacing overflow-x-hidden page-transition-enter max-w-full">
          {/* Mobile Header with Back Button */}
          <MobilePageHeader title={t('nav.referFriend')} />
          
          {/* Hero Banner */}
          <div className="relative rounded-2xl overflow-hidden border border-amber-500/30 !mt-0">
            {/* Background image with golden overlay */}
            <img src={referBannerBg} alt="" className="absolute inset-0 w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#1a1000]/90 via-[#1a1000]/70 to-[#1a1000]/50" />
            <div className="absolute inset-0 bg-gradient-to-br from-amber-900/40 via-transparent to-amber-800/20" />
            
            
            <div className="relative z-10 p-6 md:py-6 md:px-10 flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="space-y-4">
                <h1 className="text-xl sm:text-2xl md:text-4xl font-black tracking-tight bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 bg-clip-text text-transparent [text-shadow:none]">
                  {t('referFriend.referAFriend')}
                </h1>
                
                <div className="flex gap-3">
                  <div className="bg-card/80 backdrop-blur-sm border border-amber-500/30 rounded-xl px-6 py-2 flex items-center gap-3">
                    <p className="text-xs text-gray-400">{t('referFriend.youEarn')}</p>
                    <span className="text-amber-400 font-bold text-xl">$100</span>
                  </div>
                  <div className="bg-card/80 backdrop-blur-sm border border-amber-500/30 rounded-xl px-6 py-2 flex items-center gap-3">
                    <p className="text-xs text-gray-400">{t('referFriend.theyEarn')}</p>
                    <span className="text-amber-400 font-bold text-xl">$100</span>
                  </div>
                </div>
                
                <p className="text-gray-200 text-sm sm:text-base md:text-lg">
                  {t('referFriend.everyoneWinsInviteNowAnd')}
                </p>
              </div>
              
              <div className="relative w-40 h-40 md:w-72 md:h-72 md:-my-8 overflow-hidden">
                <img 
                  src={referHeroImage} 
                  alt={t('referFriend.referAFriend2')} 
                  className="w-full h-[115%] object-contain object-top mix-blend-lighten"
                />
                <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-[#1a1000] to-transparent" />
              </div>
            </div>
          </div>

          {/* Generate Referral Link Section */}
          <div className="flex flex-col md:flex-row items-center gap-8 bg-card/50 rounded-2xl p-6 md:p-10 border border-border">
            <div className="relative w-56 h-56 md:w-64 md:h-64 overflow-hidden flex-shrink-0">
              <img 
                src={referGenerateLinkImage} 
                alt={t('referFriend.generateReferralLink')} 
                className="w-full h-[115%] object-contain object-top mix-blend-lighten scale-110 origin-top"
              />
              <div className="absolute bottom-0 left-0 right-0 h-10 bg-gradient-to-t from-card to-transparent" />
            </div>
            
            <div className="flex-1 space-y-4 text-center md:text-left">
              <h2 className="text-lg sm:text-xl md:text-2xl font-bold text-foreground">
                {t('referFriend.generateYourUniqueReferralLink')}
              </h2>
              <p className="text-muted-foreground text-sm sm:text-base">
                {t('referFriend.clickTheButtonBelowTo')}
              </p>
              
              <div className="space-y-2 flex flex-col items-center md:items-start">
                <label className="text-sm text-muted-foreground">{t('referFriend.referralLink')}</label>
                <div className="flex items-center gap-2 bg-background border border-border rounded-xl px-4 h-12 w-full max-w-md">
                  <span className="flex-1 text-sm text-foreground truncate">{referralLink}</span>
                  <Button 
                    variant="ghost" 
                    size="icon"
                    onClick={handleCopy}
                    className="hover:bg-casino-gold/20 w-10 h-10 rounded-xl tap-feedback"
                  >
                    {copied ? (
                      <Check className="w-5 h-5 text-cyan-500" />
                    ) : (
                      <Copy className="w-5 h-5 text-muted-foreground" />
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Earn Rewards Section */}
          <div className="text-center space-y-6">
            <div>
            <h2 className="text-xl sm:text-2xl md:text-3xl font-black text-foreground mb-2">
              {t('referFriend.earnRewardsInstantly')}
              </h2>
              <div className="w-16 h-1 bg-amber-500 mx-auto rounded-full" />
            </div>
            <p className="text-muted-foreground text-sm sm:text-base md:text-lg max-w-2xl mx-auto">
              {t('referFriend.getBonusesOrPointsEvery')}
            </p>
          </div>

          {/* Benefits Grid - Desktop: 2 columns with dealer in center */}
          <div className="relative max-w-5xl mx-auto">
            {/* Mobile Layout */}
            <div className="md:hidden grid grid-cols-1 gap-3">
              {benefits.map((benefit, index) => (
                <div 
                  key={index}
                  className="relative bg-gradient-to-r from-[#0a1420] to-[#132033] rounded-xl p-2 pl-3 flex items-center justify-between overflow-hidden group transition-all border border-transparent"
                  style={{
                    boxShadow: '0 4px 20px rgba(245, 158, 11, 0.15), inset 0 -2px 0 0 rgba(245, 158, 11, 0.4)'
                  }}
                >
                  <div className="space-y-1 z-10 flex-1">
                    <h3 className="text-base font-black text-foreground">{benefit.title}</h3>
                    <p className="text-xs text-gray-400">{benefit.description}</p>
                  </div>
                  <img 
                    src={benefit.image} 
                    alt={benefit.title}
                    className="w-24 h-24 object-contain z-10 group-hover:scale-110 transition-transform"
                  />
                </div>
              ))}
            </div>
            
            {/* Desktop Layout - 3 columns with dealer in middle */}
            <div className="hidden md:grid md:grid-cols-3 gap-6 items-center">
              {/* Left Column - 2 boxes stacked */}
              <div className="flex flex-col gap-3">
                {[benefits[0], benefits[2]].map((benefit, index) => (
                  <div 
                    key={index}
                    className="relative bg-gradient-to-r from-[#0a1420] to-[#132033] rounded-xl p-2 pl-4 flex items-center justify-between overflow-visible group transition-all border border-transparent"
                    style={{
                      boxShadow: '0 4px 20px rgba(245, 158, 11, 0.15), inset 0 -2px 0 0 rgba(245, 158, 11, 0.4)'
                    }}
                  >
                    <div className="space-y-0.5 z-10 flex-1">
                      <h3 className="text-lg font-black text-foreground">{benefit.title}</h3>
                      <p className="text-xs text-gray-400 max-w-[120px]">{benefit.description}</p>
                    </div>
                    <img 
                      src={benefit.image} 
                      alt={benefit.title}
                      className="w-28 h-28 object-contain z-10 group-hover:scale-110 transition-transform -mr-2 -my-2"
                    />
                  </div>
                ))}
              </div>
              
              {/* Center - Dealer Image */}
              <div className="flex justify-center items-center">
                <div className="relative w-72 h-72 overflow-hidden">
                  <img 
                    src={referEarnRewardsImage} 
                    alt={t('referFriend.earnRewards')} 
                    className="w-full h-[115%] object-contain object-top mix-blend-lighten drop-shadow-2xl"
                  />
                  <div className="absolute bottom-0 left-0 right-0 h-10 bg-gradient-to-t from-background to-transparent" />
                </div>
              </div>
              
              {/* Right Column - 2 boxes stacked */}
              <div className="flex flex-col gap-3">
                {[benefits[1], benefits[3]].map((benefit, index) => (
                  <div 
                    key={index}
                    className="relative bg-gradient-to-r from-[#0a1420] to-[#132033] rounded-xl p-2 pl-4 flex items-center justify-between overflow-visible group transition-all border border-transparent"
                    style={{
                      boxShadow: '0 4px 20px rgba(245, 158, 11, 0.15), inset 0 -2px 0 0 rgba(245, 158, 11, 0.4)'
                    }}
                  >
                    <div className="space-y-0.5 z-10 flex-1">
                      <h3 className="text-lg font-black text-foreground">{benefit.title}</h3>
                      <p className="text-xs text-gray-400 max-w-[120px]">{benefit.description}</p>
                    </div>
                    <img 
                      src={benefit.image} 
                      alt={benefit.title}
                      className="w-28 h-28 object-contain z-10 group-hover:scale-110 transition-transform -mr-2 -my-2"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Referrals Section */}
          <div className="mt-6 sm:mt-8 space-y-4 sm:space-y-6">
            <h2 className="text-lg sm:text-xl font-bold text-foreground">{t('referFriend.referrals')}</h2>
            
            {/* User Stats Bar - Leaderboard Style */}
            <div className="bg-[#1a1a1a] rounded-xl p-2.5 border border-blue-500/20 shadow-[0_0_15px_rgba(59,130,246,0.08)]">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <Avatar className="w-7 h-7">
                    <AvatarImage src={userAvatar} />
                    <AvatarFallback className="text-xs">ME</AvatarFallback>
                  </Avatar>
                  <span className="text-foreground font-medium text-sm">{t('referFriend.myName')}</span>
                </div>
                
                <div className="h-5 w-px bg-border" />
                
                <div className="flex items-center gap-4">
                  <div className="flex flex-col">
                    <span className="text-muted-foreground text-[10px]">{t('referFriend.totalReferrals')}</span>
                    <span className="text-primary font-bold text-sm">4</span>
                  </div>
                  
                  <div className="flex flex-col">
                    <span className="text-muted-foreground text-[10px]">{t('referFriend.totalEarned')}</span>
                    <span className="text-primary font-bold text-sm">$400</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Referrals Table - Leaderboard Style */}
            <div className="bg-card rounded-xl border border-border overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[500px]">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left py-2 px-2 md:px-4 text-muted-foreground font-medium text-xs md:text-sm">#</th>
                      <th className="text-left py-2 px-2 md:px-4 text-muted-foreground font-medium text-xs md:text-sm">{t('referFriend.user')}</th>
                      <th className="text-left py-2 px-2 md:px-4 text-muted-foreground font-medium text-xs md:text-sm">{t('referFriend.balance')}</th>
                      <th className="text-left py-2 px-2 md:px-4 text-muted-foreground font-medium text-xs md:text-sm hidden sm:table-cell">{t('referFriend.vipLevel')}</th>
                      <th className="text-left py-2 px-2 md:px-4 text-muted-foreground font-medium text-xs md:text-sm hidden md:table-cell">{t('referFriend.date')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { position: 1, name: "Tony Stark", balance: 2450, level: 1, date: "Aug 24, 2013", color: "text-yellow-400 border-yellow-400/50" },
                      { position: 2, name: "Pepper Pots", balance: 1830, level: 2, date: "May 29, 2017", color: "text-gray-400 border-gray-400/50" },
                      { position: 3, name: "Steve", balance: 975, level: 3, date: "Nov 28, 2015", color: "text-orange-400 border-orange-400/50" },
                      { position: 4, name: "Robert", balance: 540, level: 4, date: "Oct 25, 2019", color: "text-cyan-400 border-cyan-400/50" },
                    ].map((referral) => (
                      <tr key={referral.position} className="border-b border-border/50 hover:bg-secondary/50 h-7">
                        <td className="py-1.5 px-2 md:px-4">
                          <span className={`inline-flex items-center justify-center w-5 h-5 md:w-6 md:h-6 rounded-lg bg-card/80 border text-[10px] md:text-xs font-bold ${referral.color}`}>
                            {referral.position}
                          </span>
                        </td>
                        <td className="py-1.5 px-2 md:px-4">
                          <div className="flex items-center gap-1.5 md:gap-2">
                            <Avatar className="w-5 h-5 md:w-6 md:h-6">
                              <AvatarImage src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${referral.name}`} />
                              <AvatarFallback className="text-[8px]">{referral.name.charAt(0)}</AvatarFallback>
                            </Avatar>
                            <span className="text-foreground text-[10px] md:text-xs">{referral.name}</span>
                          </div>
                        </td>
                        <td className="py-1.5 px-2 md:px-4">
                          <span className="text-green-400 font-medium text-[10px] md:text-xs">${referral.balance.toLocaleString()}</span>
                        </td>
                        <td className="py-1.5 px-2 md:px-4 hidden sm:table-cell">
                          <span className="text-muted-foreground text-xs">VIP {referral.level}</span>
                        </td>
                        <td className="py-1.5 px-2 md:px-4 hidden md:table-cell">
                          <span className="text-blue-400 text-xs">{referral.date}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              
              {/* Pagination - Leaderboard Style */}
              <div className="flex items-center justify-center gap-2 py-4 border-t border-border/30">
                <button className="w-8 h-8 flex items-center justify-center rounded-lg bg-card border border-border text-muted-foreground hover:bg-cyan-500/10 hover:border-cyan-500/50 transition-colors">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                {[1, 2, 3].map((page) => (
                  <button
                    key={page}
                    className={`w-8 h-8 flex items-center justify-center rounded-lg text-sm font-medium transition-all ${
                      page === 1
                        ? 'bg-gradient-to-br from-cyan-500 to-blue-500 text-white'
                        : 'bg-card border border-border text-muted-foreground hover:text-foreground hover:border-cyan-500/50'
                    }`}
                  >
                    {page}
                  </button>
                ))}
                <span className="text-muted-foreground text-sm px-1">...</span>
                <button className="w-8 h-8 flex items-center justify-center rounded-lg text-sm font-medium bg-card border border-border text-muted-foreground hover:text-foreground hover:border-cyan-500/50 transition-all">
                  8
                </button>
                <button className="w-8 h-8 flex items-center justify-center rounded-lg bg-card border border-border text-muted-foreground hover:bg-cyan-500/10 hover:border-cyan-500/50 transition-colors">
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        
        <Footer />
        </main>
      </div>
      
      <MobileBottomNav onMenuClick={toggleSidebar} />
    </div>
  );
};

export default ReferFriend;
