import { StaticContentPage } from '@/components/StaticContentPage';

import { useTranslation } from 'react-i18next';
const PrivacyPolicy = () => {
  const { t } = useTranslation();
  return (
  <StaticContentPage
    title={t('privacyPolicy.privacyPolicy')}
    lastUpdated={t('privacyPolicy.january152026')}
    sections={[
      {
        title: t('privacyPolicy.n1InformationWeCollect'),
        content: (
          <div className="space-y-3">
            <p>{t('privacyPolicy.weCollectInformationYouProvide')}</p>
            <p>{t('privacyPolicy.weAlsoAutomaticallyCollectCertain')}</p>
          </div>
        ),
      },
      {
        title: t('privacyPolicy.n2HowWeUseYour'),
        content: (
          <div className="space-y-3">
            <p>{t('privacyPolicy.weUseYourInformationTo')}</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>{t('privacyPolicy.provideMaintainAndImproveThe')}</li>
              <li>{t('privacyPolicy.processTransactionsAndSendRelated')}</li>
              <li>{t('privacyPolicy.verifyYourIdentityAndPrevent')}</li>
              <li>{t('privacyPolicy.complyWithLegalObligationsKyc')}</li>
              <li>{t('privacyPolicy.sendPromotionalCommunicationsWithYour')}</li>
              <li>{t('privacyPolicy.monitorAndAnalyzeUsagePatterns')}</li>
              <li>{t('privacyPolicy.enforceResponsibleGamblingMeasures')}</li>
            </ul>
          </div>
        ),
      },
      {
        title: t('privacyPolicy.n3InformationSharing'),
        content: (
          <div className="space-y-3">
            <p>{t('privacyPolicy.weDoNotSellYour')}</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>{t('privacyPolicy.serviceProvidersWhoAssistIn')}</li>
              <li>{t('privacyPolicy.paymentProcessorsForTransactionHandling')}</li>
              <li>{t('privacyPolicy.regulatoryAuthoritiesAsRequiredBy')}</li>
              <li>{t('privacyPolicy.lawEnforcementWhenRequiredBy')}</li>
            </ul>
          </div>
        ),
      },
      {
        title: t('privacyPolicy.n4CookiesAndTracking'),
        content: (
          <div className="space-y-3">
            <p>{t('privacyPolicy.weUseCookiesAndSimilar')}</p>
            <p>{t('privacyPolicy.youCanManageCookiePreferences')}</p>
          </div>
        ),
      },
      {
        title: t('privacyPolicy.n5DataRetention'),
        content: (
          <p>{t('privacyPolicy.weRetainYourPersonalInformation')}</p>
        ),
      },
      {
        title: t('privacyPolicy.n6YourRights'),
        content: (
          <div className="space-y-3">
            <p>{t('privacyPolicy.dependingOnYourJurisdictionYou')}</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>{t('privacyPolicy.accessThePersonalInformationWe')}</li>
              <li>{t('privacyPolicy.requestCorrectionOfInaccurateInformation')}</li>
              <li>{t('privacyPolicy.requestDeletionOfYourInformation')}</li>
              <li>{t('privacyPolicy.objectToOrRestrictCertain')}</li>
              <li>{t('privacyPolicy.dataPortabilityReceiveYourData')}</li>
              <li>{t('privacyPolicy.withdrawConsentWhereProcessingIs')}</li>
            </ul>
            <p>{t('privacyPolicy.toExerciseTheseRightsContact')}</p>
          </div>
        ),
      },
      {
        title: t('privacyPolicy.n7DataSecurity'),
        content: (
          <p>{t('privacyPolicy.weImplementIndustryStandardSecurity')}</p>
        ),
      },
      {
        title: t('privacyPolicy.n8ChildrenSPrivacy'),
        content: (
          <p>{t('privacyPolicy.thePlatformIsNotIntended')}</p>
        ),
      },
      {
        title: t('privacyPolicy.n9ContactUs'),
        content: (
          <div className="space-y-2">
            <p>{t('privacyPolicy.forPrivacyRelatedInquiriesContact')}</p>
            <p>{t('privacyPolicy.emailPrivacyNeonplayIo')}</p>
            <p>{t('privacyPolicy.weWillRespondToAll')}</p>
          </div>
        ),
      },
    ]}
  />
  );
};

export default PrivacyPolicy;
