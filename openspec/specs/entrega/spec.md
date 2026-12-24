# entrega Specification

## Purpose

Defines the verifiable delivery-readiness checks for the finished system: enforced backend test coverage, clean-database migration and seed verification, Unit of Work commit hygiene, critical-flow regression expectations, and the delivery documentation contract (reproducible setup, screenshots, delivery checklist, sandbox payment procedure).

## Requirements

### Requirement: Critical-flow regression suite

The automated backend suite SHALL verify the four critical flows end to end: the authentication session lifecycle, atomic order creation, order FSM transition rules with stock accounting, and payment webhook idempotency. A regression in any of these flows MUST fail the suite.

#### Scenario: Authentication lifecycle verified

- **WHEN** the backend suite runs
- **THEN** register, login, refresh-token rotation, refresh-reuse revocation of all tokens, and logout are all asserted and pass

#### Scenario: Order-creation atomicity verified

- **WHEN** the backend suite runs
- **THEN** an order whose validation fails after writes (for example insufficient stock on a later line) leaves no partial order, order lines, or history rows persisted

#### Scenario: FSM invalid transitions and stock restoration verified

- **WHEN** the backend suite runs
- **THEN** invalid state transitions are rejected and cancelling a confirmed order restores the previously decremented stock within the same unit of work

#### Scenario: Webhook idempotency verified

- **WHEN** the backend suite runs
- **THEN** a duplicated or concurrent payment notification confirms the order once, and the applied state comes from the payment provider rather than the notification payload

### Requirement: Backend coverage gate

The backend suite SHALL report line coverage of the application package and expose a delivery check that MUST exit non-zero when total coverage is not greater than 60%. Code excluded from the measurement SHALL be limited to entry points executed as standalone commands and the exclusion SHALL be documented.

#### Scenario: Coverage reported

- **WHEN** the coverage check runs against the backend suite
- **THEN** it reports total line coverage for the application package

#### Scenario: Gate passes above the threshold

- **GIVEN** total line coverage greater than 60%
- **WHEN** the coverage check runs
- **THEN** it exits successfully

#### Scenario: Gate fails at or below the threshold

- **GIVEN** total line coverage of 60% or less
- **WHEN** the coverage check runs
- **THEN** it exits non-zero and identifies the least-covered files

### Requirement: Clean-database migration verification

The delivery suite SHALL verify the migration chain against a throwaway database created empty for that purpose: apply all migrations, reverse the latest one, and re-apply it, without operating on development or test databases.

#### Scenario: Upgrade to head on an empty database

- **GIVEN** a newly created empty database
- **WHEN** `alembic upgrade head` runs against it
- **THEN** the command finishes without error and the full schema exists

#### Scenario: Downgrade one step and re-upgrade

- **GIVEN** the throwaway database is at head
- **WHEN** `alembic downgrade -1` runs followed by `alembic upgrade head`
- **THEN** the latest migration's objects are removed by the downgrade and recreated by the re-upgrade, both without error

#### Scenario: Throwaway database cleaned up

- **WHEN** the verification finishes, whether it passed or failed
- **THEN** the throwaway database is dropped

#### Scenario: Skipped when provisioning is impossible

- **GIVEN** the configured database user cannot create databases
- **WHEN** the delivery suite runs
- **THEN** the migration verification is skipped with an explicit reason instead of failing

### Requirement: Seed loads on a clean database

The delivery suite SHALL verify that the seed command populates the reference data on a freshly migrated empty database and can be repeated without errors.

#### Scenario: Reference data present after seed

- **GIVEN** the throwaway database was just migrated to head
- **WHEN** the seed command runs against it
- **THEN** the four roles, the six order states, the payment methods and the environment-configured admin user exist

#### Scenario: Seed repeatable on the clean database

- **GIVEN** the seed command already ran on the throwaway database
- **WHEN** it runs a second time
- **THEN** it finishes without error and the reference-data counts are unchanged

### Requirement: Unit of Work commit hygiene guard

The delivery suite SHALL fail when any application module outside the unit-of-work boundary commits or rolls back a database session directly, naming the offending file and line.

#### Scenario: Clean codebase passes

- **GIVEN** session commit and rollback calls exist only inside the unit-of-work module
- **WHEN** the hygiene guard runs
- **THEN** it passes

#### Scenario: Direct commit detected

- **GIVEN** a module outside the unit-of-work boundary calls commit or rollback on the session directly
- **WHEN** the hygiene guard runs
- **THEN** it fails naming that file and line

### Requirement: Reproducible clean-machine setup documentation

The README SHALL allow an evaluator to run backend and frontend on a clean machine following only the README: documented prerequisites MUST match the versions the code actually requires, application setup MUST be separable from optional development tooling, and the README MUST document how to run both test suites and the migration verification commands.

#### Scenario: Prerequisites match the code

- **WHEN** the README's documented prerequisites are compared with the frontend's declared engine versions and the backend's declared dependencies
- **THEN** the documented versions match them

#### Scenario: Application setup is self-contained

- **WHEN** an evaluator follows the README's setup sections on a clean machine
- **THEN** the backend and the frontend can be installed, migrated, seeded and started without consulting any development-tooling section

#### Scenario: Test and migration instructions present

- **WHEN** a developer opens the README
- **THEN** it documents how to run the backend suite with its coverage check, the frontend suite, and the Alembic upgrade/downgrade verification commands

### Requirement: Screenshots table

The README SHALL include a screenshots table linking at least 10 distinct screens of the running system, with every referenced image committed to the repository.

#### Scenario: At least ten distinct screens

- **WHEN** the screenshots table is read
- **THEN** it lists at least 10 different routes of the system, each with a short description and a link to a committed image

#### Scenario: Linked images resolve

- **WHEN** any link in the screenshots table is opened
- **THEN** the referenced image file exists in the repository and shows the described screen

### Requirement: Delivery checklist

The README SHALL include a delivery checklist mapping every course delivery criterion to its verification command or artifact and to a status, with manual or deferred items explicitly marked as such.

#### Scenario: Every criterion mapped

- **WHEN** the delivery checklist is read
- **THEN** each course delivery criterion has an entry with a status and a pointer to the command, artifact or procedure that verifies it

#### Scenario: Deferred items explicit

- **GIVEN** deployment and the demo video are outside this change's scope
- **WHEN** the delivery checklist is read
- **THEN** those rows are marked as deferred or manual instead of presented as satisfied

### Requirement: Sandbox payment verification procedure

The README SHALL document a manual procedure to verify the payment flow in the MercadoPago sandbox, including credential setup, a sandbox test card, the payment steps and the expected order state transition, and MUST state that the webhook end-to-end step requires a publicly reachable backend URL.

#### Scenario: Procedure steps documented

- **WHEN** a reader follows the sandbox payment section of the README
- **THEN** it lists the sandbox credentials to configure, a test card to use, the steps to create and pay an order, and the expected `PENDIENTE` to `CONFIRMADO` transition

#### Scenario: Public URL requirement stated

- **WHEN** the reader reaches the webhook step of the procedure
- **THEN** the documentation states that this step needs a publicly reachable backend URL and is deferred together with deployment
