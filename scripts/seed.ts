import path from 'path';
import { seedFirstPartyFromFile } from './seed-first-party';

const filePath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(process.cwd(), 'data', 'first-party-routes.json');

seedFirstPartyFromFile(filePath)
  .then((report) => {
    console.log(JSON.stringify(report, null, 2));
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
