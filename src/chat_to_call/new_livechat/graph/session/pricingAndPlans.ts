export type PublishingPlanName =
  | 'Global Publishing Plan'
  | 'Nationwide Publishing Plan'
  | 'Kickstarter Publishing Plan';

function detectMostRecentPublishingPlan(allAIText: string, allThreeShown: boolean): PublishingPlanName | null {
  if (allThreeShown) return null;
  const lower = allAIText.toLowerCase();
  const idxGlobal = lower.lastIndexOf('global publishing plan');
  const idxNationwide = lower.lastIndexOf('nationwide publishing plan');
  const idxKickstarter = lower.lastIndexOf('kickstarter publishing plan');
  const maxIdx = Math.max(idxGlobal, idxNationwide, idxKickstarter);
  if (maxIdx < 0) return null;
  if (maxIdx === idxGlobal) return 'Global Publishing Plan';
  if (maxIdx === idxNationwide) return 'Nationwide Publishing Plan';
  return 'Kickstarter Publishing Plan';
}

/** Extracts pricing questions, budget constraints, plan visibility, and plan confirmation signals. */
export function analyzePricingAndPlanSignals(
  humanTexts: string[],
  allAIText: string,
  lastHumanText: string,
  lastAIText: string
) {
  let priceAskCount = 0;
  for (const txt of humanTexts) {
    if (/\b(price|prices|pricing|cost|costs|packages?|publishing plans?|how much|what (?:is|are) your (?:rates|fees|prices|charge))\b/i.test(txt)) {
      priceAskCount++;
    }
  }

  const userInsistingOnPrice =
    priceAskCount >= 2 ||
    /\b(just tell me|tell me (?:the )?price|what is the price|tell me first|cost first|without giving)\b/i.test(
      lastHumanText
    );

  const priceRangeAlreadyGiven = /\$399\s*to\s*\$2,?999/i.test(allAIText);
  const allThreePlansAlreadyShown =
    (/\$699\b/.test(allAIText) && /\$999\b/.test(allAIText) && /\$1,?799\b/.test(allAIText)) ||
    (/Kickstarter Publishing Plan/i.test(allAIText) &&
      /Nationwide Publishing Plan/i.test(allAIText) &&
      /Global Publishing Plan/i.test(allAIText));

  const specificPlanSuggested = detectMostRecentPublishingPlan(allAIText, allThreePlansAlreadyShown);
  const singlePlanPriceAlreadyGiven = /\$(?:699|999|1,?799)\b/.test(allAIText);
  const nationwideAlreadyPitched = /Nationwide Publishing Plan/i.test(allAIText);
  const kickstarterAlreadyPitched = /Kickstarter Publishing Plan/i.test(allAIText);
  const twentyPercentDiscountAlreadyGiven =
    /\b20%\s*(?:courtesy|promotional)?\s*discount\b|\$559\b|\$799\b|\$1,?439\b/i.test(allAIText);

  const userHasTightOrFixedBudget =
    /\b(fixed\s*(?:income|budget|ssn|social\s*security|pension|disability)|ssn\s*(?:budget|income)|social\s*security|tight\s*budget|low\s*budget|limited\s*budget|small\s*budget|on a budget|monthly\s*payments?|installments?|no\s*upfront)\b/i.test(
      lastHumanText
    );

  const userCannotAffordCurrentPlan =
    userHasTightOrFixedBudget ||
    /\b(afford|can'?t afford|cannot afford|can not afford|too expensive|too high|out of (?:my )?(?:budget|range)|way too much)\b/i.test(
      lastHumanText
    );

  const asksBookEarningsOnly =
    /\b(how much (?:it |my book |i )?(?:earns?|makes?|will make|will earn|can make|sells?)|check how much)\b/i.test(
      lastHumanText
    ) && !/\b(publish|cost|fee|charge|package|plan|service)\b/i.test(lastHumanText);

  const userExplicitlyAskingPricingOrBudget =
    !asksBookEarningsOnly &&
    (userCannotAffordCurrentPlan ||
      /\b(price|prices|pricing|cost|costs|packages?|publishing plans?|marketing plans?|marketing bundles?|overall (?:payment )?total|combined (?:payment )?total|total payment|payment total|quote|no budget|not a budget|not a bugest|don'?t have a budget|dont have a budget|my budget|budget is|discount|smaller plan|cheaper plan|other plans)\b/i.test(
        lastHumanText
      ) ||
      /\bhow much (?:does it cost|do you charge|is it|is this plan|are your packages|for the package|to publish)\b/i.test(
        lastHumanText
      ));

  const userAskingAllOrOtherPlans =
    /\b(all (?:your )?(?:plans|packages|options)|other (?:plans|packages|options|tiers)|compare|cheaper|lower|smaller plan|different plans)\b/i.test(
      lastHumanText
    );

  const userAskingToSeePlans =
    /\b(please share (?:the |your )?(?:plans?|packages?|details|options)|share plans|show me (?:the |your )?(?:plans?|packages?)|show plans|share details|what (?:are|is) (?:the |your )?plans|what do you offer|what is your offer)\b/i.test(
      lastHumanText
    );

  const aiJustAskedPlanFit =
    Boolean(specificPlanSuggested) &&
    /\b(cover everything|have in mind|looking for|right fit|aligns? with|work for your|sound closer|sound like)\b/i.test(
      lastAIText
    );

  const userSelectedFromThreePlans =
    allThreePlansAlreadyShown &&
    !userExplicitlyAskingPricingOrBudget &&
    /\b(kickstarter|nationwide|global|first one|second one|third one|\$699|\$999|\$1,?799)\b/i.test(lastHumanText);

  const userConfirmedPlanFits =
    (aiJustAskedPlanFit &&
      !userExplicitlyAskingPricingOrBudget &&
      /\b(yes|yeah|yep|sure|ok|okay|sounds good|looks good|perfect|it does|covers|good|great|right|works)\b/i.test(
        lastHumanText
      )) ||
    userSelectedFromThreePlans;

  return {
    priceAskCount,
    userInsistingOnPrice,
    priceRangeAlreadyGiven,
    allThreePlansAlreadyShown,
    specificPlanSuggested,
    singlePlanPriceAlreadyGiven,
    nationwideAlreadyPitched,
    kickstarterAlreadyPitched,
    twentyPercentDiscountAlreadyGiven,
    userHasTightOrFixedBudget,
    userCannotAffordCurrentPlan,
    userExplicitlyAskingPricingOrBudget,
    userAskingAllOrOtherPlans,
    userAskingToSeePlans,
    userConfirmedPlanFits,
  };
}
