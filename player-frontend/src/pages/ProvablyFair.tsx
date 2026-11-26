import { StaticContentPage } from '@/components/StaticContentPage';

import { useTranslation } from 'react-i18next';
const ProvablyFair = () => {
  const { t } = useTranslation();
  return (
  <StaticContentPage
    title={t('provablyFair.provablyFair')}
    lastUpdated={t('provablyFair.january152026')}
    sections={[
      {
        title: t('provablyFair.whatIsProvablyFair'),
        content: (
          <div className="space-y-3">
            <p>{t('provablyFair.provablyFairIsACryptographic')}</p>
            <p>{t('provablyFair.thisSystemEnsuresThatNeither')}</p>
          </div>
        ),
      },
      {
        title: t('provablyFair.howItWorks'),
        content: (
          <div className="space-y-3">
            <p>{t('provablyFair.theProvablyFairSystemUses')}</p>
            <ul className="list-disc pl-5 space-y-2">
              <li><strong>{t('provablyFair.serverSeed')}</strong>{' '}{t('provablyFair.aRandomStringGeneratedBy')}</li>
              <li><strong>{t('provablyFair.clientSeed')}</strong>{' '}{t('provablyFair.aRandomStringProvidedBy')}</li>
              <li><strong>{t('provablyFair.nonce')}</strong>{' '}{t('provablyFair.aCounterThatIncrementsWith')}</li>
            </ul>
          </div>
        ),
      },
      {
        title: t('provablyFair.verificationProcess'),
        content: (
          <div className="space-y-3">
            <p>{t('provablyFair.afterEachGameRoundYou')}</p>
            <ol className="list-decimal pl-5 space-y-2">
              <li><strong>{t('provablyFair.beforeTheGame')}</strong>{' '}{t('provablyFair.youReceiveTheHashSha')}</li>
              <li><strong>{t('provablyFair.duringTheGame')}</strong>{' '}{t('provablyFair.yourClientSeedAndThe')}</li>
              <li><strong>{t('provablyFair.afterTheGame')}</strong>{' '}{t('provablyFair.theActualServerSeedIs')}</li>
              <li><strong>{t('provablyFair.combineAndVerify')}</strong>{' '}{t('provablyFair.usingTheServerSeedClient')}</li>
            </ol>
          </div>
        ),
      },
      {
        title: t('provablyFair.serverAndClientSeeds'),
        content: (
          <div className="space-y-3">
            <p><strong>{t('provablyFair.serverSeed')}</strong>{' '}{t('provablyFair.generatedUsingACryptographicallySecure')}</p>
            <p><strong>{t('provablyFair.clientSeed')}</strong>{' '}{t('provablyFair.youCanViewAndChange')}</p>
            <p><strong>{t('provablyFair.nonce')}</strong>{' '}{t('provablyFair.startsAt0ForEach')}</p>
          </div>
        ),
      },
      {
        title: t('provablyFair.hashVerification'),
        content: (
          <div className="space-y-3">
            <p>{t('provablyFair.toVerifyAGameResult')}</p>
            <div className="bg-background rounded-lg p-3 font-mono text-xs">
              <p>{t('provablyFair.resultHmacSha256ServerSeed')}</p>
            </div>
            <p>{t('provablyFair.theResultingHashIsThen')}</p>
            <p>{t('provablyFair.youCanFindTheSeeds')}</p>
          </div>
        ),
      },
      {
        title: t('provablyFair.thirdPartyAudits'),
        content: (
          <div className="space-y-3">
            <p>{t('provablyFair.inAdditionToTheProvably')}</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>{t('provablyFair.randomNumberGeneratorRngIntegrity')}</li>
              <li>{t('provablyFair.gameMathematicsAndReturnTo')}</li>
              <li>{t('provablyFair.complianceWithGamingRegulationsAnd')}</li>
              <li>{t('provablyFair.softwareSecurityAndDataProtection')}</li>
            </ul>
          </div>
        ),
      },
      {
        title: t('provablyFair.transparencyCommitment'),
        content: (
          <p>{t('provablyFair.neonPlayIsCommittedTo')}</p>
        ),
      },
    ]}
  />
  );
};

export default ProvablyFair;
