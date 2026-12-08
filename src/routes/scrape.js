import express from 'express';
import Joi from 'joi';
import { scrapePrompts } from '../crawler/GrokTemplateCrawler.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

const scrapeSchema = Joi.object({
  prompts: Joi.array().items(
    Joi.string().min(1).max(10000)
  ).min(1).required()
});

const SUPPORTED_PROVIDERS = ['grok'];

router.post('/:provider', async (req, res, next) => {
  try {
    const { provider } = req.params;

    if (!SUPPORTED_PROVIDERS.includes(provider)) {
      return res.status(400).json({
        success: false,
        error: `Unsupported provider: '${provider}'. Supported providers: ${SUPPORTED_PROVIDERS.join(', ')}`
      });
    }

    const { error, value } = scrapeSchema.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        error: error.details[0].message
      });
    }

    const { prompts } = value;

    logger.info(`Processing ${prompts.length} prompt(s) for provider '${provider}'`);

    const results = await scrapePrompts(prompts);

    const failures = results.filter(r => !r.success);
    if (failures.length > 0) {
      return res.status(500).json({
        success: false,
        error: `${failures.length} of ${results.length} prompt(s) failed`,
        failures: failures.map(f => ({ error: f.error }))
      });
    }

    const responseData = results.map(r => r.result);

    logger.info(`Successfully processed ${results.length} prompt(s) for provider '${provider}'`);

    res.json({
      success: true,
      count: results.length,
      results: responseData
    });

  } catch (error) {
    next(error);
  }
});

export default router;
