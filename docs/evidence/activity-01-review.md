ReserveHub – MERN Backend Code Review  
Files examined (no modifications):  

Category	Files (path)
Entry & bootstrap	server/server.js, server/app.js, server/config/env.js, server/config/db.js
Data models	server/models/User.js, server/models/Resource.js, server/models/Booking.js
Error handling	server/middleware/errorMiddleware.js, server/utils/AppError.js
Seed / scripts	server/scripts/seed.js
---

1. Key Architectural Observations
Observation	Detail
Startup flow	server.js loads env, then app, then connectDB(). connectDB() calls mongoose.connect(env.mongoUri); on failure it logs a credential‑redacted message and process.exit(1). After DB connect succeeds, app.listen(env.port) starts the HTTP server.
Environment configuration	dotenv.config() loads server/.env. Missing MONGO_URI causes a fatal exit. PORT defaults to 5000; NODE_ENV defaults to 'development'; CLIENT_URL defaults to http://localhost:5173. All values are Object.frozen after validation.
Express setup	CORS is restricted to env.clientUrl. express.json() parses bodies. A /api/health endpoint reports DB readiness via mongoose.connection.readyState. notFound and errorHandler middleware are registered last.
Model relationships	Booking.userId → User (many‑to‑one) and Booking.resourceId → Resource (many‑to‑one). No cascade‑delete or virtuals are defined. Resource has a compound index {category:1, isActive:1}; Booking has {resourceId:1,status:1,startTime:1,endTime:1} and {userId:1,startTime:-1}.
Error propagation	errorHandler (4‑arg middleware) inspects error name, code, and isOperational flags, returning appropriate HTTP status codes (400, 409, 500). It sanitises MongoDB URIs from logs. If headers already sent, it re‑passes the error to Express.
Seed script	seed.js refuses to run when NODE_ENV === 'production'. It idempotently seeds 11 Resource documents using a findOne + create pattern, then closes the mongoose connection. No Users or Bookings are seeded.
---

2. High‑Priority Findings
#	Finding	File:Line	Why it matters
H1	Password stored in plain text – User.password has no pre('save') hook; comment at line 25 acknowledges hashing must be implemented.	server/models/User.js:22‑27	If auth routes are added later, every password will be persisted unhashed → data‑breach risk.
H2	No NoSQL‑injection protection – No sanitiser (e.g., express-mongo-sanitize) before JSON bodies reach Mongoose queries.	server/app.js:16‑20 (CORS only)	Once query‑building controllers exist, attacker‑controlled $gt, $ne, etc. could be injected.
H3	CORS origin may be mis‑configured for production – CLIENT_URL defaults to localhost; production must point at the real front‑end domain.	server/config/env.js:47‑51; server/app.js:16‑20	Wrong origin blocks the frontend from calling the API; overly permissive * would expose the API to any origin.
---

3. Medium‑Priority Findings
#	Finding	File:Line	Why it matters
M1	No double‑booking prevention – schema only validates endTime > startTime; no constraint or query to stop overlapping confirmed bookings for the same resource.	server/models/Booking.js:27‑36	Two users could book the same resource at overlapping times, violating business rule.
M2	Referential integrity not enforced – Booking.userId / resourceId use ref: but Mongoose does not guarantee the referenced document exists.	server/models/Booking.js:10‑19	Orphan bookings with dangling ObjectIds; populate() returns null silently.
M3	No cascade / delete‑protection hooks – Deleting a User or Resource leaves bookings with broken references.	server/models/User.js, server/models/Resource.js	Data‑integrity problems when records are removed.
M4	endTime validator short‑circuits on invalid startTime – `if (!isValidDate(this.startTime)		!isValidDate(value)) return true;` lets an invalid endTime pass when startTime is not a valid Date.
M5	No API routes mounted – app.js registers only /api/health; notFound catches every other request.	server/app.js:39	Confirms API surface not yet built.
M6	Hard startup failure on DB loss – connectDB() calls process.exit(1); server never listens if MongoDB is down.	server/config/db.js:18	No automatic recovery; requires external process manager.
M7	Silent environment defaults – NODE_ENV, CLIENT_URL, PORT default to development values if .env missing, hiding mis‑configuration.	server/config/env.js:42‑51	Production may run with wrong defaults without obvious error.
M8	Seed script bypasses finally on DB‑connect failure – connectDB()’s process.exit(1) aborts before seed’s finally can close the connection.	server/scripts/seed.js:104 vs server/config/db.js:18	Connection may remain open on seed failure.
M9	Email regex permissive – /^[^\s@]+@[^\s@]+\.[^\s@]+$/ accepts many technically invalid addresses.	server/models/User.js:3	Minor; not a security issue but could affect data quality.
---

4. Low‑Priority Findings
#	Finding	File:Line
L1	No API version prefix – health endpoint at /api/health; no /api/v1/... pattern for future routes.	server/app.js:23
L2	Resource.capacity validator message redundant – min: 1 already ensures ≥1; custom Number.isInteger message “Capacity must be an integer” is informational.	server/models/Resource.js:39
L3	Console‑only logging in errorHandler – console.error with no structured logger or external service integration.	server/middleware/errorMiddleware.js:91‑97
L4	AppError.status derived from string comparison – String(statusCode).startsWith('4') rather than numeric check.	server/utils/AppError.js:12
L5	Booking status default 'confirmed' with no state‑machine – No enforcement of allowed transitions (e.g., cancelled → confirmed).	server/models/Booking.js:43
---

5. Recommended Fixes (ordered by impact)
Add bcrypt/argon2 password‑hashing hook to UserSchema.pre('save') – essential before any auth route.
Install and use express-mongo-sanitize (or equivalent) in app.js before any route handlers.
Make production env vars required – remove defaults for NODE_ENV and CLIENT_URL when NODE_ENV === 'production'; fail fast if missing.
Add retry/back‑off in connectDB() – limited attempts before process.exit(1) so transient DB outages don’t instantly kill the process.
Fix endTime validator – remove the return true short‑circuit; instead return false (reject) when either date is invalid, or add a schema‑level validate that startTime is a real Date.
Implement overlap‑prevention for bookings – either a pre‑save application‑level check (using a MongoDB session/transaction) or a compound query that rejects overlapping startTime/endTime; see detailed discussion below.
Add referential‑integrity safeguards – Mongoose middleware or service‑layer code that validates userId/resourceId existence before saving a booking, and/or configure onto: 'User' with justOne: true and usePushEach: true options.
Extend seed script to also seed User and Booking data, or rename to seedResources.js to match scope.
Add structured logging (e.g., pino/winston) and rate‑limiting to app.js.
Introduce API versioning (/api/v1/...) once routes are created.
---

6. Confirm‑Bug vs Potential Risk vs Unimplemented Feature
Classification	Examples
Confirmed bug (code exists, demonstrable flaw)	H1 – password stored plaintext (no hook). <br> M4 – endTime validator short‑circuit allowing invalid dates. <br> M6 – process.exit(1) on DB failure preventing server start. <br> M8 – seed’s finally never runs when connectDB() exits.
Potential risk (code pattern that could become a bug once the feature is wired)	H2 – No NoSQL‑injection sanitiser (risk once query controllers exist). <br> M1 – No double‑booking guard (race‑condition risk when bookings are created concurrently). <br> M2/M3 – Missing referential‑integrity / cascade handling (orphan records when users/resources are deleted). <br> M7 – Silent env defaults could mask mis‑configuration in production.
Intentionally unimplemented feature (no code, by design)	Authentication routes/controllers, JWT issuance, route versioning (/api/v1/), booking status transition logic, cascade‑delete policies, full‑text search indexes, rate‑limiting, structured logging.
---

7. Re‑evaluation of the Booking.endTime Validator & Mongoose Date Casting
Mongoose automatically casts schema fields to the declared type.  

startTime and endTime are defined as type: Date. When a request body supplies a ISO‑string or Date object, Mongoose converts it; if the string is malformed, casting may produce null or an invalid Date (where value.getTime() is NaN).
Current validator (Booking.js:28‑36):

jsvalidator(value) {
  if (!isValidDate(this.startTime) || !isValidDate(value)) return true; // pass
  return value.getTime() > this.startTime.getTime();
},
Issues:

this.startTime after casting – Mongoose will have already transformed the submitted startTime into a Date object (or null if casting failed). If the original payload was an invalid date, this.startTime could be null/an invalid Date, making isValidDate(this.startTime) false. The validator then returns true, permitting any endTime value, even one that is also invalid.
isValidDate definition (Booking.js:5‑6) checks value instanceof Date && !Number.isNaN(value.getTime()). This works for genuine Date instances but fails to guard against null/undefined that may result from casting errors.
Short‑circuit return true – Intended as “if dates are invalid, consider the check passed”, but it effectively disables the overlap check whenever either date is not a valid Date. This can let bookings with nonsensical dates slip through, especially if the client sends malformed JSON that Mongoose partially coerces.
Recommended fix

jsvalidator(value) {
  // Ensure both values are valid Date instances after Mongoose casting
  if (!startTime instanceof Date || isNaN(startTime.getTime())) {
    return false; // reject – startTime not a valid date
  }
  if (!(value instanceof Date) || isNaN(value.getTime())) {
    return false; // reject – endTime not a valid date
  }
  return value.getTime() > startTime.getTime();
},
where startTime is captured earlier in the validator closure (Mongoose passes the document’s current values; you can access this.startTime safely after confirming it is a Date).  

Result: The validator will now reject bookings where either startTime or endTime cannot be cast to a valid Date, preventing malformed dates from being persisted.

---

8. Safety of a Proposed Double‑Booking Prevention Mechanism under Concurrent Requests
A naïve approach often seen in early prototypes:

js// controller‑level pseudo‑code
const existing = await Booking.findOne({
  resourceId,
  status: 'confirmed',
  // simple overlap test
  $or: [
    { startTime: { $lt: endTime }, endTime: { $gt: startTime } }
  ]
});
if (existing) throw new AppError('Resource already booked', 409);
await Booking.create({ resourceId, startTime, endTime, userId });
Why it is not safe under concurrency:

Problem	Explanation
Race condition between findOne and create	Two simultaneous requests can both read no overlapping booking (because the other’s write has not yet committed) and both insert overlapping bookings, violating the business rule.
No transaction isolation	Mongoose findOne + create are separate operations; without a MongoDB session/transaction there is no guarantee of atomicity.
Compound index cannot directly enforce “no overlap”	MongoDB supports unique indexes on exact field values, but not on a logical “overlap” condition. A unique index on {resourceId, startTime, endTime} would only prevent identical intervals, not overlapping ones.
Safer patterns

MongoDB multi‑document transaction (available in MongoDB ≥ 4.0 with replica set).
js   const session = await mongoose.startSession();
   session.startTransaction();
   try {
     const overlap = await Booking.findOne({ resourceId, status: 'confirmed',
       $or: [{ startTime: { $lt: endTime }, endTime: { $gt: startTime } }] }
     ).session(session);
     if (overlap) throw new Error('Double‑booked');
     await Booking.create({ resourceId, startTime, endTime, userId }, { session });
     await session.commitTransaction();
   } catch (err) {
     await session.abortTransaction();
   } finally {
     session.endSession();
   }
   Guarantees that either the overlap check and the insert happen atomically.  

Application‑level advisory lock (e.g., Redis SETNX or a MongoDB findAndModify with new: true and a query that matches overlapping intervals). This works if a Redis or comparable lock service is already part of the stack.
Schema validator with async query – not supported by Mongoose (validators are synchronous).
Recommendation for ReserveHub:  

If the deployment runs on a MongoDB replica set (≥ 4.0), wrap the overlap check + creation in a transaction as shown above.
If transactions are not feasible, employ a Redis-based distributed lock (or MongoDB findOneAndUpdate with upsert: false that first attempts to “reserve” the slot) before inserting the booking.
Document the chosen concurrency strategy and ensure all booking‑creation routes use it.
---

10. Immediate Action Items (Before Any API Development)
Priority	Action	Rationale
High	Implement password hashing (pre('save') hook with bcrypt/argon2).	Without it, any future auth route would store plaintext passwords – a severe data‑breach risk.
High	Fix endTime validator to reject invalid dates (as described).	Prevents malformed bookings from being persisted; currently a soft bug that becomes a hard issue once booking creation is wired.
Medium	Add express-mongo-sanitize (or equivalent) before any route handlers.	Stops NoSQL‑injection when query‑building controllers are added.
Medium	Make production env vars mandatory (remove defaults for NODE_ENV, CLIENT_URL).	Avoids silent mis‑configuration that could break the frontend or expose the API.
Medium	Add DB‑connection retry/back‑off before process.exit(1).	Improves resilience to transient MongoDB outages.
Low	Extend seed script to also seed User and Booking data, or rename to reflect its scope.	Clarifies script intent and ensures complete test data.
Low	Add structured logging and rate‑limiting once routes exist.	Operational observability and abuse protection.
---

Report prepared on: 2025‑08‑27. All findings are based on the actual source code present in the repository; no files were modified during this review.