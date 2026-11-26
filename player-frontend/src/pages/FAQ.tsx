import { StaticContentPage } from '@/components/StaticContentPage';

import { useTranslation } from 'react-i18next';
const FAQ = () => {
  const { t } = useTranslation();
  return (
  <StaticContentPage
    title={t('fAQ.faqAndHelpCenter')}
    sections={[
      {
        title: t('fAQ.accountAndRegistration'),
        content: (
          <div className="space-y-4">
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.howDoICreateAn')}</p>
              <p>{t('fAQ.clickTheSignUpButton')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.iForgotMyPasswordHow')}</p>
              <p>{t('fAQ.clickForgotPasswordOnThe')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.howDoIVerifyMy')}</p>
              <p>{t('fAQ.goToYourProfileSettings')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.canIChangeMyUsername')}</p>
              <p>{t('fAQ.usernamesCanBeChangedOnce')}</p>
            </div>
          </div>
        ),
      },
      {
        title: t('fAQ.depositsAndWithdrawals'),
        content: (
          <div className="space-y-4">
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.whatPaymentMethodsDoYou')}</p>
              <p>{t('fAQ.weAcceptMajorCreditDebit')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.whatAreTheMinimumAnd')}</p>
              <p>{t('fAQ.minimumDepositIs10Or')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.howLongDoWithdrawalsTake')}</p>
              <p>{t('fAQ.withdrawalProcessingTimesCryptoWithin')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.areThereWithdrawalFees')}</p>
              <p>{t('fAQ.neonPlayDoesNotCharge')}</p>
            </div>
          </div>
        ),
      },
      {
        title: t('fAQ.gamesAndGameplay'),
        content: (
          <div className="space-y-4">
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.areTheGamesFair')}</p>
              <p>{t('fAQ.yesAllOurGamesUse')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.whatTypesOfGamesAre')}</p>
              <p>{t('fAQ.weOfferSlotsLiveCasino')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.canIPlayOnMobile')}</p>
              <p>{t('fAQ.yesNeonPlayIsFully')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.whatIsRtp')}</p>
              <p>{t('fAQ.rtpReturnToPlayerIs')}</p>
            </div>
          </div>
        ),
      },
      {
        title: t('fAQ.bonusesAndPromotions'),
        content: (
          <div className="space-y-4">
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.howDoIClaimA')}</p>
              <p>{t('fAQ.availableBonusesAppearOnThe')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.whatAreWageringRequirements')}</p>
              <p>{t('fAQ.wageringRequirementsSpecifyHowMany')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.howDoesTheVipProgram')}</p>
              <p>{t('fAQ.earnXpPointsThroughGameplay')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.howDoesTheReferralProgram')}</p>
              <p>{t('fAQ.shareYourUniqueReferralLink')}</p>
            </div>
          </div>
        ),
      },
      {
        title: t('fAQ.technicalIssues'),
        content: (
          <div className="space-y-4">
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.aGameFrozeOrDisconnected')}</p>
              <p>{t('fAQ.ifAGameIsInterrupted')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.theWebsiteIsLoadingSlowly')}</p>
              <p>{t('fAQ.tryClearingYourBrowserCache')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.whichBrowsersAreSupported')}</p>
              <p>{t('fAQ.weSupportTheLatestVersions')}</p>
            </div>
          </div>
        ),
      },
      {
        title: t('fAQ.responsibleGaming'),
        content: (
          <div className="space-y-4">
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.howDoISetDeposit')}</p>
              <p>{t('fAQ.goToProfileAccountSettings')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.howDoISelfExclude')}</p>
              <p>{t('fAQ.visitProfileAccountSettingsResponsible')}</p>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1">{t('fAQ.whereCanIGetHelp')}</p>
              <p>{t('fAQ.visitOurResponsibleGamblingPage')}</p>
            </div>
          </div>
        ),
      },
      {
        title: t('fAQ.contactSupport'),
        content: (
          <div className="space-y-3">
            <p>{t('fAQ.ourSupportTeamIsAvailable')}</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>{t('fAQ.liveChat')}</strong>{' '}{t('fAQ.clickTheSupportButtonOn')}</li>
              <li><strong>{t('fAQ.email')}</strong>{' '}{t('fAQ.supportNeonplayIoResponseWithin')}</li>
              <li><strong>{t('fAQ.telegram')}</strong>{' '}{t('fAQ.neonplaysupport')}</li>
            </ul>
          </div>
        ),
      },
    ]}
  />
  );
};

export default FAQ;
