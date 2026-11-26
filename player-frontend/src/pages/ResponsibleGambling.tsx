import { StaticContentPage } from '@/components/StaticContentPage';

import { useTranslation } from 'react-i18next';
const ResponsibleGambling = () => {
  const { t } = useTranslation();
  return (
  <StaticContentPage
    title={t('responsibleGambling.responsibleGambling')}
    lastUpdated={t('responsibleGambling.january152026')}
    sections={[
      {
        title: t('responsibleGambling.ourCommitment'),
        content: (
          <div className="space-y-3">
            <p>{t('responsibleGambling.atNeonPlayWeAre')}</p>
            <p>{t('responsibleGambling.weProvideARangeOf')}</p>
          </div>
        ),
      },
      {
        title: t('responsibleGambling.selfAssessment'),
        content: (
          <div className="space-y-3">
            <p>{t('responsibleGambling.askYourselfTheseQuestionsTo')}</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>{t('responsibleGambling.doYouSpendMoreTime')}</li>
              <li>{t('responsibleGambling.doYouFeelRestlessOr')}</li>
              <li>{t('responsibleGambling.haveYouTriedToControl')}</li>
              <li>{t('responsibleGambling.doYouGambleToEscape')}</li>
              <li>{t('responsibleGambling.afterLosingMoneyDoYou')}</li>
              <li>{t('responsibleGambling.haveYouLiedToFamily')}</li>
              <li>{t('responsibleGambling.haveYouJeopardizedRelationshipsJobs')}</li>
            </ul>
            <p>{t('responsibleGambling.ifYouAnsweredYesTo')}</p>
          </div>
        ),
      },
      {
        title: t('responsibleGambling.settingLimits'),
        content: (
          <div className="space-y-3">
            <p>{t('responsibleGambling.weOfferSeveralLimitSetting')}</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>{t('responsibleGambling.depositLimits')}</strong>{' '}{t('responsibleGambling.setDailyWeeklyOrMonthly')}</li>
              <li><strong>{t('responsibleGambling.sessionLimits')}</strong>{' '}{t('responsibleGambling.setTimeRemindersForYour')}</li>
              <li><strong>{t('responsibleGambling.lossLimits')}</strong>{' '}{t('responsibleGambling.setAMaximumAmountYou')}</li>
              <li><strong>{t('responsibleGambling.wagerLimits')}</strong>{' '}{t('responsibleGambling.setMaximumBetAmountsPer')}</li>
            </ul>
            <p>{t('responsibleGambling.youCanSetOrAdjust')}</p>
          </div>
        ),
      },
      {
        title: t('responsibleGambling.selfExclusion2'),
        content: (
          <div className="space-y-3">
            <p>{t('responsibleGambling.ifYouFeelYouNeed')}</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>{t('responsibleGambling.coolOffPeriod')}</strong>{' '}{t('responsibleGambling.n24Hours7DaysOr')}</li>
              <li><strong>{t('responsibleGambling.selfExclusion')}</strong>{' '}{t('responsibleGambling.n6Months1YearOr')}</li>
              <li><strong>{t('responsibleGambling.permanentExclusion')}</strong>{' '}{t('responsibleGambling.indefiniteAccountClosure')}</li>
            </ul>
            <p>{t('responsibleGambling.duringSelfExclusionYouWill')}</p>
          </div>
        ),
      },
      {
        title: t('responsibleGambling.recognizingProblemGambling'),
        content: (
          <div className="space-y-3">
            <p>{t('responsibleGambling.warningSignsOfProblemGambling')}</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>{t('responsibleGambling.spendingMoreMoneyAndTime')}</li>
              <li>{t('responsibleGambling.findingItHardToManage')}</li>
              <li>{t('responsibleGambling.havingArgumentsWithFamilyOr')}</li>
              <li>{t('responsibleGambling.losingInterestInUsualActivities')}</li>
              <li>{t('responsibleGambling.alwaysThinkingOrTalkingAbout')}</li>
              <li>{t('responsibleGambling.lyingAboutGamblingOrHiding')}</li>
              <li>{t('responsibleGambling.chasingLossesOrGamblingTo')}</li>
              <li>{t('responsibleGambling.gamblingUntilAllMoneyIs')}</li>
              <li>{t('responsibleGambling.borrowingMoneySellingPossessionsOr')}</li>
            </ul>
          </div>
        ),
      },
      {
        title: t('responsibleGambling.tipsForResponsibleGambling'),
        content: (
          <div className="space-y-3">
            <ul className="list-disc pl-5 space-y-1">
              <li>{t('responsibleGambling.setABudgetBeforeYou')}</li>
              <li>{t('responsibleGambling.setATimeLimitFor')}</li>
              <li>{t('responsibleGambling.neverChaseYourLosses')}</li>
              <li>{t('responsibleGambling.donTGambleWhenYou')}</li>
              <li>{t('responsibleGambling.takeRegularBreaksDuringPlay')}</li>
              <li>{t('responsibleGambling.balanceGamblingWithOtherActivities')}</li>
              <li>{t('responsibleGambling.neverBorrowMoneyToGamble')}</li>
              <li>{t('responsibleGambling.rememberThatGamblingIsEntertainment')}</li>
            </ul>
          </div>
        ),
      },
      {
        title: t('responsibleGambling.supportOrganizations'),
        content: (
          <div className="space-y-3">
            <p>{t('responsibleGambling.ifYouOrSomeoneYou')}</p>
            <ul className="list-disc pl-5 space-y-2">
              <li><strong>{t('responsibleGambling.nationalCouncilOnProblemGambling')}</strong> 1-800-522-4700 (24/7)</li>
              <li><strong>{t('responsibleGambling.gamblersAnonymous')}</strong>{' '}{t('responsibleGambling.wwwGamblersanonymousOrg')}</li>
              <li><strong>{t('responsibleGambling.gamcare')}</strong>{' '}{t('responsibleGambling.wwwGamcareOrgUk0808')}</li>
              <li><strong>{t('responsibleGambling.begambleaware')}</strong>{' '}{t('responsibleGambling.wwwBegambleawareOrg08088020')}</li>
              <li><strong>{t('responsibleGambling.gamblingTherapy')}</strong>{' '}{t('responsibleGambling.wwwGamblingtherapyOrgOnlineSupport')}</li>
            </ul>
            <p>{t('responsibleGambling.youCanAlsoReachOur')}</p>
          </div>
        ),
      },
    ]}
  />
  );
};

export default ResponsibleGambling;
