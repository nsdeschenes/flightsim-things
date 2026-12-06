import type {SimulatorInventory} from '@flightsim-things/contract';
import {feedbackStyles} from '../styles/feedback';
import {Tooltip} from '@base-ui/react/tooltip';
import * as stylex from '@stylexjs/stylex';
import {controlStyles} from '../styles/control-styles';
import {typography} from '../styles/typography.stylex';

import {useQuery} from '@tanstack/react-query';
import {desktopQueries} from '../queries';
import {simulatorLabel} from '../library';
import {Link} from '@tanstack/react-router';
import {Heading} from './heading';
import {Section} from './section';
import {
  TableContainer,
  TableRow,
  Table,
  TableCaption,
  TableHeaderCell,
  TableCell,
} from './table';

export function AddonTables() {
  const inventories = useQuery(desktopQueries.scannedLibrary);
  const library = inventories.data;
  return (
    <>
      <Heading>Addons</Heading>
      {inventories.isError && (
        <p role="alert" {...stylex.props(feedbackStyles.alert)}>
          Could not load addon library.
        </p>
      )}
      {inventories.isSuccess && inventories.data.length === 0 && (
        <p>
          Save your Packages or Community folder and scan in Settings.{' '}
          <Link to="/settings">Open Settings</Link>
        </p>
      )}
      {library?.map(inventory => (
        <SimulatorAddons key={inventory.simulator} inventory={inventory} />
      ))}
    </>
  );
}

function SimulatorAddons({inventory}: {inventory: SimulatorInventory}) {
  const label = simulatorLabel(inventory.simulator);
  const addons = inventory.addons.toSorted((a, b) => a.name.localeCompare(b.name));
  return (
    <Section aria-label={label}>
      <Heading as="h3">{label}</Heading>
      {addons.length > 0 ? (
        <TableContainer>
          <Table>
            <TableCaption>
              {label} Addons (<span {...stylex.props(styles.data)}>{addons.length}</span>)
            </TableCaption>
            <thead>
              <TableRow>
                <TableHeaderCell scope="col">Addon name</TableHeaderCell>
                <TableHeaderCell scope="col">Folder</TableHeaderCell>
              </TableRow>
            </thead>
            <tbody>
              {addons.map(addon => (
                <TableRow key={addon.folderName}>
                  <TableCell>{addon.name}</TableCell>
                  <TableCell {...stylex.props(styles.data)}>
                    <Tooltip.Root>
                      <Tooltip.Trigger
                        render={<span />}
                        tabIndex={0}
                        aria-describedby={`${inventory.simulator}-${encodeURIComponent(addon.folderName)}-path`}
                      >
                        {addon.folderName}
                      </Tooltip.Trigger>
                      <Tooltip.Portal>
                        <Tooltip.Positioner sideOffset={8}>
                          <Tooltip.Popup
                            id={`${inventory.simulator}-${encodeURIComponent(addon.folderName)}-path`}
                            role="tooltip"
                            {...stylex.props(controlStyles.tooltip, styles.data)}
                          >
                            {addon.folderPath}
                          </Tooltip.Popup>
                        </Tooltip.Positioner>
                      </Tooltip.Portal>
                    </Tooltip.Root>
                  </TableCell>
                </TableRow>
              ))}
            </tbody>
          </Table>
        </TableContainer>
      ) : (
        <p>No addons found in the last scan.</p>
      )}
    </Section>
  );
}

const styles = stylex.create({
  data: {fontFamily: typography.mono, fontWeight: 400},
});
