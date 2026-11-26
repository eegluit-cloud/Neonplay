import { useState } from 'react';
import { useSidebar } from '@/hooks/useSidebar';
import { Sidebar } from '@/components/Sidebar';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { MobilePageHeader } from '@/components/MobilePageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LoginModal } from '@/components/LoginModal';
import { RegisterModal } from '@/components/RegisterModal';

import { useTranslation } from 'react-i18next';
const AMOE = () => {
  const { t } = useTranslation();
  const { sidebarOpen, toggleSidebar } = useSidebar();
  const [signInOpen, setSignInOpen] = useState(false);
  const [signUpOpen, setSignUpOpen] = useState(false);
  
  // Step state
  const [step, setStep] = useState<'claim' | 'generate' | 'postal'>('claim');
  const [generatedCode, setGeneratedCode] = useState('********');
  
  // Claim form state
  const [claimData, setClaimData] = useState({
    username: '',
    email: '',
  });
  
  // Postal form state
  const [formData, setFormData] = useState({
    addressLine1: '',
    addressLine2: '',
    city: '',
    state: '',
    postalCode: '',
    country: '',
    email: '',
  });
  
  const [submitted, setSubmitted] = useState(false);
  const [amoeCode, setAmoeCode] = useState('');

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (claimData.username && claimData.email) {
      setStep('generate');
    }
  };

  const handleGenerateCode = () => {
    // Generate a 15-digit alphanumeric code
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = '';
    for (let i = 0; i < 15; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setGeneratedCode(code);
  };

  const handleProceedToPostal = () => {
    if (generatedCode !== '********') {
      setStep('postal');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Generate a mock AMOE code
    const code = 'AMOE-' + Math.random().toString(36).substring(2, 10).toUpperCase();
    setAmoeCode(code);
    setSubmitted(true);
  };

  return (
    <div className="min-h-screen min-h-[100dvh] bg-background">
      <Header 
        onOpenSignIn={() => setSignInOpen(true)} 
        onOpenSignUp={() => setSignUpOpen(true)} 
        onToggleSidebar={toggleSidebar} 
      />
      
      <Sidebar isOpen={sidebarOpen} onToggle={toggleSidebar} onOpenSpinGift={() => {}} onOpenBonusClaimed={() => {}} />
      
      <div className={`transition-all duration-300 pt-14 md:pt-16 pb-20 md:pb-0 ${sidebarOpen ? 'md:ml-56' : 'md:ml-16'}`}>
        <MobilePageHeader title="AMOE" />
        
        <main className="p-3 md:p-4 lg:p-6 space-y-6">
          {/* Step 1: Claim Bonus - Username & Email */}
          {step === 'claim' && (
            <div>
              <h1 className="text-2xl md:text-3xl font-bold text-white mb-6">
                {t('aMOE.alternativeMethodOfEntryAmoe')}
              </h1>

              <div className="relative">
                <div className="absolute -inset-[1px] rounded-xl bg-gradient-to-r from-cyan-400/50 via-cyan-500/50 to-cyan-400/50" />
                <div className="relative bg-[#0a0e14] rounded-xl p-5 md:p-8">
                  <p className="text-white text-sm md:text-base mb-4">
                    {t('aMOE.toClaimYourExclusive')}{' '}<span className="text-cyan-400 font-semibold">{t('aMOE.n300Bonus')}</span>{t('aMOE.pleaseFollowTheFollowingClaim')}
                  </p>
                  
                  <div className="text-muted-foreground text-sm space-y-1 mb-4">
                    <p>{t('aMOE.n1EnterYourNeonPlay')}</p>
                    <p>{t('aMOE.n2EnterTheEmailAddress')}</p>
                  </div>
                  
                  <p className="text-muted-foreground text-sm mb-6">
                    {t('aMOE.afterSuccessfullySubmittingTheRequired')}
                  </p>
                  
                  <form onSubmit={handleNextStep} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="username" className="text-muted-foreground text-xs uppercase tracking-wide">
                          {t('aMOE.enterYourUsername')}
                        </Label>
                        <Input 
                          id="username"
                          value={claimData.username}
                          onChange={(e) => setClaimData({ ...claimData, username: e.target.value })}
                          className="h-11 bg-[#1a1f26] border-border text-white mt-1"
                          placeholder={t('aMOE.tony')}
                        />
                      </div>
                      <div>
                        <Label htmlFor="claimEmail" className="text-muted-foreground text-xs uppercase tracking-wide">
                          {t('aMOE.yourEmail')}
                        </Label>
                        <Input 
                          id="claimEmail"
                          type="email"
                          value={claimData.email}
                          onChange={(e) => setClaimData({ ...claimData, email: e.target.value })}
                          className="h-11 bg-[#1a1f26] border-border text-white mt-1"
                          placeholder="Tony@Gmail.Com"
                        />
                      </div>
                    </div>
                    
                    <Button 
                      type="submit"
                      className="bg-gradient-to-r from-cyan-500 to-cyan-400 hover:from-cyan-600 hover:to-cyan-500 text-black font-semibold"
                    >
                      {t('aMOE.nextStep')}
                    </Button>
                  </form>
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Generate Unique Postal Code */}
          {step === 'generate' && (
            <div>
              <h1 className="text-2xl md:text-3xl font-bold text-white mb-6 uppercase tracking-wide">
                {t('aMOE.generateYourUniquePostalCode')}
              </h1>
              
              <div className="relative">
                <div className="absolute -inset-[1px] rounded-xl bg-gradient-to-r from-cyan-400/50 via-cyan-500/50 to-cyan-400/50" />
                <div className="relative bg-[#0a0e14] rounded-xl p-5 md:p-8">
                  <p className="text-white text-sm md:text-base mb-4">
                    {t('aMOE.clickTheGenerateButtonOnce')}
                  </p>
                  
                  <p className="text-muted-foreground text-sm mb-6">
                    {t('aMOE.noteClickingTheButtonMultiple')}
                  </p>
                  
                  <div className="space-y-4">
                    <div>
                      <Label className="text-muted-foreground text-xs uppercase tracking-wide">
                        {t('aMOE.yourOneTimeClaimCode')}
                      </Label>
                      <Input 
                        value={generatedCode}
                        readOnly
                        className="h-11 bg-[#1a1f26] border-border text-white mt-1 max-w-md font-mono text-lg tracking-widest"
                      />
                    </div>
                    
                    <div className="flex gap-3">
                      <Button 
                        onClick={handleGenerateCode}
                        disabled={generatedCode !== '********'}
                        className="bg-gradient-to-r from-cyan-500 to-cyan-400 hover:from-cyan-600 hover:to-cyan-500 text-black font-semibold disabled:opacity-50"
                      >
                        {t('aMOE.generate')}
                      </Button>
                      
                      {generatedCode !== '********' && (
                        <Button 
                          onClick={handleProceedToPostal}
                          variant="outline"
                          className="border-cyan-500/50 text-cyan-400 hover:bg-cyan-500/10"
                        >
                          {t('aMOE.continueToNextStep')}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step 3: Postal Code Details */}
          {step === 'postal' && (
            <>
              {/* AMOE Info Card */}
              <div className="relative">
                <div className="absolute -inset-[1px] rounded-xl bg-gradient-to-r from-cyan-400 via-cyan-500 to-cyan-400" />
                <div className="relative bg-[#0a0e14] rounded-xl p-5 md:p-8">
                  <h1 className="text-2xl md:text-3xl font-bold text-white mb-4">
                    {t('aMOE.alternativeMethodOfEntryAmoe')}
                  </h1>
                  
                  <p className="text-muted-foreground text-sm md:text-base mb-4">
                    {t('aMOE.bySendingRequestYouWill')}
                  </p>
                  
                  <p className="text-cyan-400 text-xs md:text-sm mb-6">
                    {t('aMOE.noteAmoeIsOnlyAvailable')}
                  </p>
                  
                  {!submitted ? (
                    <Button 
                      onClick={() => setSubmitted(false)}
                      className="bg-gradient-to-r from-cyan-500 to-cyan-400 hover:from-cyan-600 hover:to-cyan-500 text-black font-semibold"
                      type="button"
                      form="amoe-form"
                    >
                      {t('aMOE.submitRequest')}
                    </Button>
                  ) : (
                    <div className="p-4 bg-cyan-500/10 border border-cyan-500/30 rounded-lg">
                      <p className="text-cyan-400 font-semibold">{t('aMOE.requestSubmitted')}</p>
                      <p className="text-white text-lg font-mono mt-2">{t('aMOE.code')}{' '}{amoeCode}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Postal Code Details Form */}
              <div className="bg-card rounded-xl p-5 md:p-8">
                <h2 className="text-xl md:text-2xl font-bold text-white mb-6">
                  {t('aMOE.postalCodeDetails')}
                </h2>
            
            <form id="amoe-form" onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* General Info */}
                <div className="space-y-4">
                  <h3 className="text-cyan-400 font-semibold text-sm">{t('aMOE.generalInfo')}</h3>
                  <div className="space-y-3">
                    <div>
                      <Label className="text-muted-foreground text-xs">{t('aMOE.createdAt')}</Label>
                      <p className="text-white text-sm">{new Date().toLocaleDateString()}</p>
                    </div>
                    <div>
                      <Label className="text-muted-foreground text-xs">{t('aMOE.status')}</Label>
                      <p className="text-white text-sm">{submitted ? t('aMOE.submitted') : t('aMOE.pending')}</p>
                    </div>
                    <div>
                      <Label className="text-muted-foreground text-xs">{t('aMOE.amoeCode')}</Label>
                      <p className="text-white text-sm font-mono">{amoeCode || '—'}</p>
                    </div>
                  </div>
                </div>

                {/* Address to post */}
                <div className="space-y-4">
                  <h3 className="text-cyan-400 font-semibold text-sm">{t('aMOE.addressToPost')}</h3>
                  <div className="space-y-3">
                    <div>
                      <Label htmlFor="addressLine1" className="text-muted-foreground text-xs">{t('aMOE.addressLine1')}</Label>
                      <Input 
                        id="addressLine1"
                        value={formData.addressLine1}
                        onChange={(e) => setFormData({ ...formData, addressLine1: e.target.value })}
                        className="h-9 bg-secondary/50 border-border text-sm"
                        placeholder={t('aMOE.enterAddress')}
                      />
                    </div>
                    <div>
                      <Label htmlFor="addressLine2" className="text-muted-foreground text-xs">{t('aMOE.addressLine2')}</Label>
                      <Input 
                        id="addressLine2"
                        value={formData.addressLine2}
                        onChange={(e) => setFormData({ ...formData, addressLine2: e.target.value })}
                        className="h-9 bg-secondary/50 border-border text-sm"
                        placeholder={t('aMOE.aptSuiteEtc')}
                      />
                    </div>
                    <div>
                      <Label htmlFor="city" className="text-muted-foreground text-xs">{t('aMOE.city')}</Label>
                      <Input 
                        id="city"
                        value={formData.city}
                        onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                        className="h-9 bg-secondary/50 border-border text-sm"
                        placeholder={t('aMOE.city2')}
                      />
                    </div>
                    <div>
                      <Label htmlFor="country" className="text-muted-foreground text-xs">{t('aMOE.country')}</Label>
                      <Input 
                        id="country"
                        value={formData.country}
                        onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                        className="h-9 bg-secondary/50 border-border text-sm"
                        placeholder={t('aMOE.country2')}
                      />
                    </div>
                    <div>
                      <Label htmlFor="postalCode" className="text-muted-foreground text-xs">{t('aMOE.postalCode')}</Label>
                      <Input 
                        id="postalCode"
                        value={formData.postalCode}
                        onChange={(e) => setFormData({ ...formData, postalCode: e.target.value })}
                        className="h-9 bg-secondary/50 border-border text-sm"
                        placeholder={t('aMOE.postalCode2')}
                      />
                    </div>
                    <div>
                      <Label htmlFor="state" className="text-muted-foreground text-xs">{t('aMOE.state')}</Label>
                      <Input 
                        id="state"
                        value={formData.state}
                        onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                        className="h-9 bg-secondary/50 border-border text-sm"
                        placeholder={t('aMOE.state2')}
                      />
                    </div>
                  </div>
                </div>

                {/* Email */}
                <div className="space-y-4">
                  <h3 className="text-cyan-400 font-semibold text-sm">{t('aMOE.email')}</h3>
                  <div>
                    <Label htmlFor="email" className="text-muted-foreground text-xs">{t('aMOE.emailAddress')}</Label>
                    <Input 
                      id="email"
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="h-9 bg-secondary/50 border-border text-sm"
                      placeholder="your@email.com"
                    />
                  </div>
                </div>
              </div>

              <div className="mt-6">
                <Button 
                  type="submit"
                  className="bg-gradient-to-r from-cyan-500 to-cyan-400 hover:from-cyan-600 hover:to-cyan-500 text-black font-semibold"
                >
                  {t('aMOE.submitRequest')}
                </Button>
              </div>
            </form>
              </div>

              <Footer />
            </>
          )}
        </main>
      </div>
      
      <MobileBottomNav onMenuClick={toggleSidebar} />
      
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
    </div>
  );
};

export default AMOE;
