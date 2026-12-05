---
title: DateUtils
---

# DateUtils

Parse, calculate and format dates.

```ts
import { DateUtils } from 'lupine.web';

const date = DateUtils.toDate('2030-01-31T12:00:00Z');
DateUtils.toYMD(date, '/'); // 2030/01/31
DateUtils.format(date, 'YYYY-MM-DD hh:mm:ss');
DateUtils.daysInMonth(2028, 2); // 29
DateUtils.diffString(new Date(), date); // the time between, such as "2 day(s), 4 hour(s)"
```
