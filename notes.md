- Prefer PM view, as extra sales or support view for voting
- Dozens of messages per day through email and form
- Expect sensitive and confidential data, limit scope for who can see what
- Prefer  not to accidentally lose a suggestion
- Incorporate voting for sales and support (if time allows)
- For demo, mock submitting and show dashboard with suggestions an functionally 
  - allow overrides for PM
  - maybe voting system
- All local

Lifecycle of a message
- exlplicit form with a textbox for request -> endpoint
- Email address that customers can send a request to ->  endpoint

ingest function/script/action -> table for raw_messages
  - send to a jobs/queue table in postgres for pgboss to handle
  - script to strip uneeded data from emails
  - Haiku call to pull out requests from a message
    - If mulitple, pulls multiple
  - Local model generate an embedding for each extracted request
    - these get saved to a processed_messages table with streamlined data and embeddings
  - Use vector search return the top 5 closest embeddings
    - suggeststion Table with their own embeddings
  - Sonnet view the 5 matches and determine which suggestion bucket is the best fit or if we need a new one
    - structured output to feed to database to create a new suggestion bucket

Suggestion Table
  - easy to read name or sentence for the suggestion "Add CSV Export"
  - includes array of links to proccesed_messages
  - computed ranking based on the number of linked messages
  - if doing voting system, include a number to track additional votes
    - maybe include a company link with votes instead of just a number
  - status open | pass | roadmap
    - if possible, do a roadmap table with priority

  UI

  PM View
  -Load list of suggestion buckets
    -Name/sentence of the suggestion with its current ranking and votes and ability to sort
    -Expand a suggestion to see specific messages tied to it and sort them 
    -Ability to remove a message from a suggestion bucket and add it to a different one
  -Create new suggestion buckets and remove ones they end up emptying out
  -Option to add to roadmap or to pass
  -Voting system option which asks for a customer to attach the vote to
    -Drilling into suggestion bucket also shows "+1" with a customer name

  Sales or Support view
  - Show the list of suggestion buckets (without drilling in to see linked messages)
  - Show the ranking and votes
  - Show the status for the roadmap
  - Voting system the PM view has 

  Email and Form Input
  - Show current status of sent request for demo purposes

  Switch at the top to change between PM, Customer, and Sales or Support 

  Error Handling
  -Expose errors that occur to the UI in friendly messages 
  -Retries in the backend, with backoff and if it doesnt work raise it up to the UI to show the PM
  -Standard UX loading and error messages if a call doesnt work


  Testing
  -Create a set of messages (both email and form) and manually classify them
    -Run the system on this set multiple times to ensure it is classifying properly
  -Evals
  -Testing for UI if time allows 


  Takeaway: Is this solving a problem for a group of people? What value is this generating

  Private repo that I share 

  