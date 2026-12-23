<?php
if (!canCreate('Monitors')) return;
?>
<div class="modal fade" id="importMonitorsModal" tabindex="-1" aria-labelledby="importMonitorsTitle" aria-hidden="true">
  <div class="modal-dialog">
    <div class="modal-content">
      <form id="importMonitorsForm" method="post" action="?view=console" enctype="multipart/form-data">
        <div class="modal-header">
          <h5 class="modal-title" id="importMonitorsTitle"><?php echo translate('Import Monitors') ?></h5>
          <button type="button" class="close" data-dismiss="modal" aria-label="Close">
            <span aria-hidden="true">&times;</span>
          </button>
        </div>
        <div class="modal-body">
          <?php
          // We have to manually insert the csrf key into the form when using a modal generated via ajax call
          echo getCSRFinputHTML();
          ?>
          <input type="hidden" name="action" value="import"/>
          <p>Choose a file saved with the console's Export button. Its monitors are added with their zones and groups. A monitor whose name is already in use is skipped.</p>
          <p>The file contains camera passwords, so keep it private.</p>
          <input type="file" name="import_file" accept=".json,application/json" required="required"/>
        </div>
        <div class="modal-footer">
          <button type="submit" class="btn btn-primary"><?php echo translate('Import') ?></button>
          <button type="button" class="btn btn-secondary" data-dismiss="modal"><?php echo translate('Cancel') ?></button>
        </div>
      </form>
    </div>
  </div>
</div>
