import express from "express";
import compression from "compression";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import notFound from "./middleware/notFound.middleware.js";
import errorHandler from "./middleware/error.middleware.js";
import { env } from "./config/env.js";
import requestId from "./middleware/request-id.middleware.js";

import routes from "./routes/index.js";

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", env.TRUST_PROXY);
app.use(requestId);
app.use(helmet());
app.use(
  cors({
    origin: env.NODE_ENV === "production" ? (env.CORS_ORIGIN ?? false) : (env.CORS_ORIGIN ?? true),
  })
);
app.use(compression());

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

app.use(morgan("dev"));

app.use("/api/v1", routes);

app.use(notFound);
app.use(errorHandler);

export default app;
