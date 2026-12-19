import { readFileSync } from 'node:fs';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { ValidationError } from '../app/errors.js';
import { errorHandler } from './errors.js';
import { createLoanBody, userIdParams } from './schemas.js';

const openapi = JSON.parse(readFileSync(new URL('../../docs/openapi.json', import.meta.url), 'utf8'));

function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError(
      result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
  }
  return result.data;
}

// HTTP layer only: validates the shape of input and maps results to responses.
export function createApp({ loanService, checkHealth }) {
  const app = express();
  app.use(express.json({ limit: '10kb' }));

  // API documentation: Swagger UI and the raw OpenAPI file.
  app.get('/openapi.json', (req, res) => res.json(openapi));
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));

  app.get('/health', async (req, res) => {
    const status = await checkHealth();
    const ok = Object.values(status).every((value) => value === 'up');
    res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'degraded', ...status });
  });

  app.get('/items', async (req, res) => {
    res.json(await loanService.listItems());
  });

  app.post('/loans', async (req, res) => {
    const body = parse(createLoanBody, req.body ?? {});
    res.status(201).json(await loanService.createLoan(body));
  });

  app.get('/users/:userId/loans', async (req, res) => {
    const { userId } = parse(userIdParams, req.params);
    res.json(await loanService.listUserLoans(userId));
  });

  app.use((req, res) => {
    res.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: `${req.method} ${req.path} does not exist` } });
  });
  app.use(errorHandler);
  return app;
}
