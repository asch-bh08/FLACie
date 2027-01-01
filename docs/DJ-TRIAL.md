# The trial of the DJ's models (4q8)

Three models on the same 40 requests, each in two ways: a call per feature (`tools`) or one small script over the features (`script`). The numbers decide whether `FLACIE_DJ_TOOLS` gets a model, which one, and which way.

```
dotnet run --project ipodsync/tests/FLACie.DjTrial
```

It needs two environment variables, the same ones the server reads: `FLACIE_CLOUDFLARE_ACCOUNT` (the account id) and `FLACIE_CLOUDFLARE_TOKEN` (an API token with Workers AI access). They are never printed.

| option | what it does |
|---|---|
| `--fake` | no keys, no network: a stand-in on this PC, to see that the trial itself works |
| `--models a,b` | other models from the list, by their short names |
| `--most 5000` | stop before this many neurons (10,000 when left out) |

| exit code | meaning |
|---|---|
| 0 | the whole list was tried |
| 2 | the options were not understood |
| 3 | a key is missing; nothing was sent |
| 4 | stopped early: the token was refused, five refusals in a row, or the most neurons reached |

**Cost.** The usual three take about 8,000 neurons together (an estimate from the length of the prompts); 10,000 a day are free, counted from 00:00 UTC. What the DJ itself uses on the same account that day comes on top, and the trial cannot see it. On the free plan Cloudflare then refuses; on a paid plan it bills, so give a lower `--most` there.

## How it is judged

- The 40 requests are a fixed list, `ipodsync/tests/FLACie.Tests/dj/trial.json`: three or four from each group of the spoken requests, talk in the room included. A request may be two or three things said one after the other; all of them have to come out right.
- The player, the library and the judge are those of `DjSpokenRequestsTests`: what counts is what is playing, queued, liked or listed afterwards, not what the model wrote.
- The reader without a model (`DjReader`) is off, so the model gets everything but plain commands. The older rules still answer when the model gives nothing, as in the app; the column "by rules" says how often that saved a request.
- The wait is the app's own: after about 5 seconds the DJ goes on without the model, and the call counts as late.
- Each request is tried once, so a difference of one or two between models says little.

## The models

The list is in one place, `TrialModels` in `ipodsync/tests/FLACie.Tests/DjTrial.cs`, with the source and the date of each price. Prices per million tokens, from [Cloudflare's price page](https://developers.cloudflare.com/workers-ai/platform/pricing/), read on 1 January 2027; none of these is on its list of models that need paid billing.

| model | in | out | |
|---|---|---|---|
| granite-4.0-h-micro | $0.017 | $0.112 | usual |
| gemma-4-26b-a4b-it | $0.100 | $0.300 | usual, with its thinking turned off |
| llama-3.3-70b-instruct-fp8-fast | $0.293 | $2.253 | usual; the DJ writes its lines with it |
| llama-4-scout-17b-16e-instruct | $0.270 | $0.850 | with `--models` |
| mistral-small-3.1-24b-instruct | $0.351 | $0.555 | with `--models` |

Look the prices up again before the day: models leave Workers AI often ([changelog](https://developers.cloudflare.com/changelog/product/workers-ai/)). A model that is gone shows as refused.
